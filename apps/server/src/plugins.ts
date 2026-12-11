import { decryptSecret, encryptSecret, secretKey } from "./secrets.js";
import { isPrivateAddress, outboundRequest } from "./net.js";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";
import { and, eq } from "drizzle-orm";
import {
  pluginManifestSchema,
  registerFormulaFunction,
  type AdminPluginInfo,
  type ClientPluginInfo,
  type ConnectedAccount,
  type FValue,
  type PageRole,
  type PluginFormulaFunction,
  type PluginManifest,
  localizeBlock,
  localizePropertyType,
  localizeSetting,
  localized,
  currentLocale,
  type Locale,
  atLeast,
} from "@nootion/shared";
import type { Db } from "./db/index.js";
import { attachments, pluginUserData, plugins } from "./db/schema.js";
import { fileStore, streamToTemp } from "./files.js";
import { HttpError, notFound, unauthorized } from "./http.js";
import { getPageRole, requirePageRole } from "./permissions.js";
import { parseMarkdown } from "./markdown-in.js";
import type { ProseMirrorNode } from "./collab.js";
import { t } from "@nootion/shared";
import { unpackPluginArchive } from "./plugin-install.js";

/** Pages changed after a point, with their text, for a plugin's own index (see ServerPluginApi.content). */
function changedContent(db: Db, after: { updatedAt: number; id: string } | null, limit: number): PluginContentPage[] {
  const n = Math.min(1000, Math.max(1, Math.floor(limit) || 200));
  const t = after ? Number(after.updatedAt) || 0 : -1;
  const id = after ? String(after.id ?? "") : "";
  const rows = db.$client
    .prepare(
      `SELECT id, kind, title, icon, workspace_id AS workspaceId, parent_id AS parentId, updated_at AS updatedAt,
              coalesce(content_text, '') AS body, coalesce(cells_text, '') AS cells
         FROM pages
        WHERE deleted_at IS NULL AND template = 0 AND kind <> 'block' AND (updated_at > ? OR (updated_at = ? AND id > ?))
        ORDER BY updated_at, id
        LIMIT ?`,
    )
    .all(t, t, id, n) as (Omit<PluginContentPage, "text"> & { body: string; cells: string })[];
  return rows.map(({ body, cells, ...r }) => ({ ...r, text: [cells, body].filter(Boolean).join("\n\n") }));
}

/** An error's message, with where a manifest is wrong ("blocks.0.id: …"). */
function describeError(e: unknown): string {
  if (e && typeof e === "object" && "issues" in e && Array.isArray(e.issues)) {
    return e.issues
      .slice(0, 3)
      .map((i: { path: PropertyKey[]; message: string }) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join(" · ");
  }
  return e instanceof Error ? e.message : String(e);
}

/** Files a plugin may ship in its assets/ folder, by extension. */
const ASSET_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** Built-in plugins ship next to the server code (src/ in dev, dist/ in the image). */
export function builtinPluginsDir(): string {
  if (process.env.BUILTIN_PLUGINS_DIR) return path.resolve(process.env.BUILTIN_PLUGINS_DIR);
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "../plugins");
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** What a plugin's route handler receives. */
export interface PluginRequest {
  /** The signed-in user, or null on public routes. */
  user: { id: string; name: string; email: string; role: "admin" | "member" | "guest" } | null;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
}

/** Sends the browser to another address (e.g. a sign-in page of another service). */
export class PluginRedirect {
  constructor(readonly url: string) {}
}

/** A file a plugin's route sends back as is (e.g. an image), instead of JSON. */
export class PluginBinary {
  constructor(
    readonly data: Buffer | Readable,
    readonly contentType: string,
  ) {}
}

/** Text a plugin's route sends as it is written (a model's answer), instead of JSON once done. */
export class PluginStream {
  constructor(
    readonly data: Readable,
    readonly contentType: string,
  ) {}
}

/** A file attached to a page, as the upload route returns it. */
export interface PluginAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string;
}

/** The object given to a plugin's server code: `export function activate(nootion) { … }`. */
export interface ServerPluginApi {
  id: string;
  /** Setting values (passwords decrypted). The plugin is restarted when they change. */
  settings: Record<string, unknown>;
  /** A folder of its own under /data, for files the plugin keeps. */
  dataDir: string;
  log: { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void };
  /** Adds an API route, served at /api/plugins/<id><path>. Paths may hold parameters: /items/:itemId. */
  route: (method: Method, path: string, handler: (req: PluginRequest) => unknown, opts?: { public?: boolean }) => void;
  /** Runs a task every `ms` milliseconds (at least one second) while the plugin is enabled. */
  every: (ms: number, task: () => unknown) => void;
  /** Adds a formula function, computed on the server: register("tva", { min: 1, max: 1, help, run: ([x]) => x * 0.2 }). */
  formulaFunction: (name: string, spec: { min: number; max: number; help: string; run: (args: FValue[]) => FValue }) => void;
  /** Access checks: a plugin only shows users what they may see. */
  pages: {
    role: (userId: string, pageId: string) => PageRole | null;
    /** Those of the pages given that the user may read (out of the trash), in the same order. */
    readable: (userId: string, pageIds: string[]) => string[];
  };
  /**
   * The text of every page, to build an index of one's own (the AI assistant's questions on everything one can read).
   * What a plugin reads here must only be shown to users through `pages.readable`.
   */
  content: {
    /**
     * Pages, databases and rows changed after `after` (oldest first, at most `limit`), templates and trash left out:
     * their title, text (and a row's values), where they are. Pass the last one's { updatedAt, id } to read on.
     */
    changed: (after: { updatedAt: number; id: string } | null, limit?: number) => PluginContentPage[];
    /** Ids of all the pages, databases and rows out of the trash (to forget the others). */
    ids: () => string[];
  };
  /** Throw this from a route to answer with an error status and message. */
  HttpError: typeof HttpError;
  /** Language of the user being served ("en", "fr"…), to write messages in it. */
  locale: () => Locale;
  /** What the plugin keeps for each user (an account on another service…), stored encrypted. Any JSON value. */
  userSecrets: {
    get: (userId: string) => unknown;
    set: (userId: string, value: unknown) => void;
    delete: (userId: string) => void;
  };
  /** Attaches a file to a page, as if the user had uploaded it (they must be able to edit the page). */
  attachments: {
    create: (input: {
      userId: string;
      pageId: string;
      filename: string;
      mimeType: string;
      data: Buffer | Readable | ReadableStream<Uint8Array>;
    }) => Promise<PluginAttachment>;
  };
  /** Return this from a route to send a file (an image…) instead of JSON. */
  binary: (data: Buffer | Readable, contentType: string) => PluginBinary;
  /** Return this from a route to send the browser to another address. */
  redirect: (url: string) => PluginRedirect;
  /**
   * Return this from a route to send text as it is written (each chunk reaches the browser at once), from a stream
   * or an async generator of strings. When the browser goes away, the stream is destroyed (the generator returns).
   */
  stream: (data: Readable | AsyncIterable<string | Buffer>, contentType?: string) => PluginStream;
  /** Page blocks (as in the editor) from Markdown: headings, lists, to-dos, quotes, code, tables, links… */
  markdown: (text: string) => ProseMirrorNode[];
  /** Address of Nootion as people open it (APP_URL), without a trailing slash. */
  appUrl: string;
  /**
   * For addresses people type: `request(url, { maxRedirects, maxBytes, allowPrivate… })` is an http(s) request that
   * refuses the server's own network (it throws) unless `allowPrivate` is set; `isPrivateAddress(ip)` tells such addresses.
   */
  net: { request: typeof outboundRequest; isPrivateAddress: typeof isPrivateAddress };
  /**
   * Calls Nootion's API as a user, with their rights (as if they had made the request): request(userId, "POST",
   * "/databases/<id>/query", { limit: 100 }). Resolves with the JSON answer; throws an HttpError on an error.
   */
  request: <T = any>(userId: string, method: Method, path: string, body?: unknown) => Promise<T>;
  /**
   * Lists the user's account on another service in "My account › Connected services": `describe` gives what to show
   * ("ada@gmail.com"), or null when they haven't connected one; `disconnect` forgets (and revokes) it.
   */
  connectedAccount: (spec: { describe: (userId: string) => string | null; disconnect: (userId: string) => unknown }) => void;
}

/** A page as `content.changed` gives it. */
export interface PluginContentPage {
  id: string;
  kind: "page" | "database" | "row";
  title: string;
  icon: string | null;
  workspaceId: string;
  parentId: string | null;
  /** Milliseconds since 1970. */
  updatedAt: number;
  /** The page's text (blocks separated by blank lines), and for a row its values ("Status: Done · Owner: Ada"). */
  text: string;
}

/** Types a plugin route may send to be shown in the browser; anything else is downloaded. */
const INLINE_PLUGIN_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

interface Route {
  method: Method;
  parts: string[];
  handler: (req: PluginRequest) => unknown;
  public: boolean;
}

interface Runtime {
  routes: Route[];
  timers: NodeJS.Timeout[];
  formulas: { info: PluginFormulaFunction; remove: () => void }[];
  account?: { describe: (userId: string) => string | null; disconnect: (userId: string) => unknown };
  deactivate?: () => unknown;
}

interface Installed {
  manifest: PluginManifest;
  dir: string;
  builtin: boolean;
  runtime: Runtime | null;
  error: string | null;
}

export class PluginManager {
  private installed = new Map<string, Installed>();
  /** Plugin folders that couldn't be read, with why. */
  readonly broken: { dir: string; error: string }[] = [];
  private key: Buffer;
  private userKey: Buffer;

  constructor(
    private db: Db,
    private opts: {
      dirs: { path: string; builtin: boolean }[];
      dataDir: string;
      appSecret: string;
      log: FastifyBaseLogger;
      maxUploadMb: number;
      appUrl: string;
      /** Calls the API in the process, as the given user. */
      inject: (userId: string, method: Method, path: string, body?: unknown) => Promise<{ status: number; json: any }>;
      /** Called after a plugin attached a file (to read its text for search). */
      onAttachment?: () => void;
      /** Lets administrators install and remove plugins from the interface (PLUGIN_INSTALL). */
      allowInstall?: boolean;
    },
  ) {
    this.key = secretKey(opts.appSecret, "nootion-plugin-settings");
    this.userKey = secretKey(opts.appSecret, "nootion-plugin-user-data");
  }

  /** Reads every manifest, then starts the enabled plugins. */
  async start() {
    for (const { path: root, builtin } of this.opts.dirs) {
      for (const dir of this.folders(root)) this.load(dir, builtin);
    }
    for (const p of this.installed.values()) if (this.isEnabled(p)) await this.activate(p);
  }

  /** Plugin folders (those holding a manifest.json) of a root, by name. */
  private folders(root: string): string[] {
    if (!fs.existsSync(root)) return [];
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".") && fs.existsSync(path.join(root, e.name, "manifest.json")))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => path.join(root, e.name));
  }

  /** Reads a plugin folder's manifest; a folder that can't be read goes in `broken`. */
  private load(dir: string, builtin: boolean): Installed | null {
    try {
      const p = { manifest: this.readManifest(dir), dir, builtin, runtime: null, error: null };
      if (this.installed.has(p.manifest.id)) throw new Error(`plugin "${p.manifest.id}" is already installed elsewhere`);
      this.installed.set(p.manifest.id, p);
      return p;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.broken.push({ dir, error });
      this.opts.log.warn(`Plugin skipped (${dir}): ${error}`);
      return null;
    }
  }

  private readManifest(dir: string): PluginManifest {
    const manifest = pluginManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")));
    for (const f of [manifest.server, manifest.client]) if (f) this.resolveFile(dir, f);
    return manifest;
  }

  async stop() {
    for (const p of this.installed.values()) await this.deactivate(p);
  }

  /** A file of the plugin; refuses paths that leave its folder. */
  private resolveFile(dir: string, file: string): string {
    const full = path.resolve(dir, file);
    if (!full.startsWith(dir + path.sep)) throw new Error(`file outside the plugin folder: ${file}`);
    if (!fs.existsSync(full)) throw new Error(`fichier introuvable : ${file}`);
    return full;
  }

  private row(id: string) {
    return this.db.select().from(plugins).where(eq(plugins.id, id)).get();
  }

  private isEnabled(p: Installed): boolean {
    const row = this.row(p.manifest.id);
    return row ? row.enabled : p.builtin && p.manifest.enabledByDefault;
  }

  // --- Settings ---------------------------------------------------------------------------------

  private encrypt(value: string): string {
    return encryptSecret(this.key, value);
  }

  private decrypt(value: string): string | null {
    return decryptSecret(this.key, value);
  }

  /** Setting values with defaults filled in and passwords decrypted. */
  private settingsOf(p: Installed): Record<string, unknown> {
    const stored = this.row(p.manifest.id)?.settings ?? {};
    const out: Record<string, unknown> = {};
    for (const s of p.manifest.settings) {
      const v = stored[s.key];
      if (s.type === "password") out[s.key] = typeof v === "string" ? this.decrypt(v) : null;
      else out[s.key] = v ?? s.default ?? (s.type === "boolean" ? false : null);
    }
    return out;
  }

  private checkValue(s: PluginManifest["settings"][number], v: string | number | boolean): string | number | boolean {
    const bad = () => new HttpError(400, "invalid_setting", t("error.invalidValue", { name: localized(s.label) }));
    switch (s.type) {
      case "boolean":
        if (typeof v !== "boolean") throw bad();
        return v;
      case "number":
        if (typeof v !== "number" || !Number.isFinite(v)) throw bad();
        return v;
      case "select":
        if (typeof v !== "string" || !s.options?.some((o) => o.value === v)) throw bad();
        return v;
      default:
        if (typeof v !== "string") throw bad();
        return v;
    }
  }

  // --- Lifecycle --------------------------------------------------------------------------------

  private async activate(p: Installed) {
    const runtime: Runtime = { routes: [], timers: [], formulas: [] };
    p.runtime = runtime;
    p.error = null;
    const id = p.manifest.id;
    if (!p.manifest.server) return;
    const dataDir = path.join(this.opts.dataDir, "plugin-data", id);
    const log = this.opts.log;
    const api: ServerPluginApi = {
      id,
      settings: this.settingsOf(p),
      dataDir,
      log: {
        info: (m) => log.info(`[plugin ${id}] ${m}`),
        warn: (m) => log.warn(`[plugin ${id}] ${m}`),
        error: (m) => log.error(`[plugin ${id}] ${m}`),
      },
      route: (method, routePath, handler, opts) => {
        if (!routePath.startsWith("/")) throw new Error('A route path starts with "/".');
        runtime.routes.push({ method, parts: routePath.split("/").filter(Boolean), handler, public: !!opts?.public });
      },
      every: (ms, task) => {
        const t = setInterval(
          () => {
            Promise.resolve()
              .then(task)
              .catch((e) => log.error(`[plugin ${id}] task: ${e instanceof Error ? e.message : e}`));
          },
          Math.max(1000, ms),
        );
        t.unref();
        runtime.timers.push(t);
      },
      formulaFunction: (name, spec) => {
        const remove = registerFormulaFunction(name, { min: spec.min, max: spec.max, help: spec.help, run: (args) => spec.run(args) });
        runtime.formulas.push({ info: { name, min: spec.min, max: spec.max === Infinity ? 99 : spec.max, help: spec.help }, remove });
      },
      pages: {
        role: (userId, pageId) => getPageRole(this.db, userId, pageId),
        readable: (userId, pageIds) => {
          const roles = new Map<string, boolean>();
          return pageIds.filter((pageId) => {
            if (typeof pageId !== "string") return false;
            if (!roles.has(pageId)) roles.set(pageId, atLeast(getPageRole(this.db, userId, pageId), "viewer"));
            return roles.get(pageId)!;
          });
        },
      },
      content: {
        changed: (after, limit = 200) => changedContent(this.db, after, limit),
        ids: () =>
          (this.db.$client.prepare(`SELECT id FROM pages WHERE deleted_at IS NULL AND template = 0 AND kind <> 'block'`).all() as { id: string }[]).map(
            (r) => r.id,
          ),
      },
      HttpError,
      locale: currentLocale,
      userSecrets: {
        get: (userId) => this.getUserSecret(id, userId),
        set: (userId, value) => this.setUserSecret(id, userId, value),
        delete: (userId) => {
          this.db
            .delete(pluginUserData)
            .where(and(eq(pluginUserData.pluginId, id), eq(pluginUserData.userId, userId)))
            .run();
        },
      },
      attachments: { create: (input) => this.createAttachment(input) },
      binary: (data, contentType) => new PluginBinary(data, contentType),
      redirect: (url) => new PluginRedirect(url),
      stream: (data, contentType = "text/plain; charset=utf-8") =>
        new PluginStream(data instanceof Readable ? data : Readable.from(data, { objectMode: false }), contentType),
      markdown: (text) => parseMarkdown(String(text ?? "")).content ?? [],
      appUrl: this.opts.appUrl,
      net: { request: outboundRequest, isPrivateAddress },
      request: async (userId, method, apiPath, body) => {
        if (!apiPath.startsWith("/")) throw new Error('An API path starts with "/".');
        const res = await this.opts.inject(userId, method, apiPath, body);
        if (res.status >= 400) throw new HttpError(res.status, res.json?.error ?? "error", res.json?.message ?? `HTTP ${res.status}`);
        return res.json;
      },
      connectedAccount: (spec) => {
        runtime.account = spec;
      },
    };
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      // The query string makes Node load the code again after an update or a restart of the plugin.
      const mod = await import(`${pathToFileURL(this.resolveFile(p.dir, p.manifest.server)).href}?v=${Date.now()}`);
      const activate = mod.activate ?? mod.default;
      if (typeof activate !== "function") throw new Error("the server code must export an activate(nootion) function");
      const result = await activate(api);
      runtime.deactivate = typeof mod.deactivate === "function" ? mod.deactivate : typeof result === "function" ? result : undefined;
    } catch (e) {
      p.error = e instanceof Error ? e.message : String(e);
      log.error(`Plugin ${id}: failed to start: ${p.error}`);
      await this.deactivate(p);
      p.error ??= "failed to start";
    }
  }

  private async deactivate(p: Installed) {
    const r = p.runtime;
    if (!r) return;
    p.runtime = null;
    for (const t of r.timers) clearInterval(t);
    for (const f of r.formulas) f.remove();
    try {
      await r.deactivate?.();
    } catch (e) {
      this.opts.log.warn(`Plugin ${p.manifest.id}: error while stopping: ${e instanceof Error ? e.message : e}`);
    }
  }

  // --- Per-user data and files ----------------------------------------------------------------

  private getUserSecret(pluginId: string, userId: string): unknown {
    const row = this.db
      .select()
      .from(pluginUserData)
      .where(and(eq(pluginUserData.pluginId, pluginId), eq(pluginUserData.userId, userId)))
      .get();
    const text = row ? decryptSecret(this.userKey, row.value) : null;
    return text === null ? null : JSON.parse(text);
  }

  private setUserSecret(pluginId: string, userId: string, value: unknown) {
    const encrypted = encryptSecret(this.userKey, JSON.stringify(value ?? null));
    this.db
      .insert(pluginUserData)
      .values({ pluginId, userId, value: encrypted, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [pluginUserData.pluginId, pluginUserData.userId], set: { value: encrypted, updatedAt: new Date() } })
      .run();
  }

  private async createAttachment(input: Parameters<ServerPluginApi["attachments"]["create"]>[0]): Promise<PluginAttachment> {
    requirePageRole(this.db, input.userId, input.pageId, "editor");
    const max = this.opts.maxUploadMb * 1024 * 1024;
    const source = Buffer.isBuffer(input.data)
      ? Readable.from([input.data])
      : input.data instanceof Readable
        ? input.data
        : Readable.fromWeb(input.data as never);
    const id = randomUUID();
    const store = fileStore(this.opts.dataDir);
    const tmp = await streamToTemp(store, source, max, () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: max / 1024 / 1024 })));
    const size = await store.putFile(id, tmp.file);
    const filename = (input.filename || "file").replace(/[\\/\r\n]/g, "_").slice(0, 255);
    const mimeType = input.mimeType.split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
    this.db.insert(attachments).values({ id, pageId: input.pageId, filename, mimeType, size, createdBy: input.userId }).run();
    this.opts.onAttachment?.();
    return { id, filename, mimeType, size, url: `/api/attachments/${id}` };
  }

  // --- Admin ------------------------------------------------------------------------------------

  adminList(): AdminPluginInfo[] {
    return [...this.installed.values()].map((p) => this.adminInfo(p));
  }

  private adminInfo(p: Installed): AdminPluginInfo {
    const stored = this.row(p.manifest.id)?.settings ?? {};
    const values: AdminPluginInfo["values"] = {};
    const current = this.settingsOf(p);
    for (const s of p.manifest.settings) {
      values[s.key] = s.type === "password" ? { set: typeof stored[s.key] === "string" } : (current[s.key] as string | number | boolean);
    }
    return {
      id: p.manifest.id,
      name: localized(p.manifest.name),
      version: p.manifest.version,
      description: localized(p.manifest.description),
      author: p.manifest.author ?? null,
      homepage: p.manifest.homepage ?? null,
      builtin: p.builtin,
      enabled: this.isEnabled(p),
      error: p.error,
      settings: p.manifest.settings.map(localizeSetting),
      values,
    };
  }

  // --- Installing -------------------------------------------------------------------------------

  /** The folder of plugins added by the administrator (<DATA_DIR>/plugins). */
  get installDir(): string | null {
    return this.opts.dirs.find((d) => !d.builtin)?.path ?? null;
  }

  /** Whether plugins may be installed and removed from the interface. */
  get canInstall(): boolean {
    return this.opts.allowInstall !== false && !!this.installDir;
  }

  private requireInstall(): string {
    const root = this.installDir;
    if (!this.canInstall || !root) throw new HttpError(403, "plugin_install_off", t("plugins.installError.off"));
    return path.resolve(root);
  }

  /**
   * Installs or updates a plugin from a .zip archive, without restarting: it is unpacked and checked aside, then takes
   * the place of the plugin's folder in one move. A new plugin stays off until the administrator turns it on; an
   * updated one keeps its settings and is restarted if it was on. Plugins that ship with Nootion can't be replaced.
   */
  async install(archive: string): Promise<{ plugin: AdminPluginInfo; updated: boolean }> {
    const root = this.requireInstall();
    fs.mkdirSync(root, { recursive: true });
    // In the same folder as the plugins, so that moving it into place is a rename, not a copy.
    const work = fs.mkdtempSync(path.join(root, ".install-"));
    try {
      const unpacked = await unpackPluginArchive(archive, path.join(work, "new"));
      let manifest: PluginManifest;
      try {
        manifest = this.readManifest(unpacked);
      } catch (e) {
        throw new HttpError(400, "invalid_manifest", t("plugins.installError.manifest", { error: describeError(e) }));
      }
      const id = manifest.id;
      const existing = this.installed.get(id);
      if (existing?.builtin) throw new HttpError(409, "builtin_plugin", t("plugins.installError.builtin", { id }));
      const taken = new Set([...this.installed.values()].filter((p) => p !== existing).map((p) => p.dir));
      let dest = existing?.dir ?? path.join(root, id);
      for (let n = 2; taken.has(dest); n++) dest = path.join(root, `${id}-${n}`);

      if (existing) await this.deactivate(existing);
      const old = path.join(work, "old");
      if (fs.existsSync(dest)) fs.renameSync(dest, old);
      try {
        fs.renameSync(unpacked, dest);
      } catch (e) {
        if (fs.existsSync(old)) fs.renameSync(old, dest);
        if (existing && this.isEnabled(existing)) await this.activate(existing);
        throw e;
      }
      // A folder of that name that couldn't be read before has just been replaced.
      this.forgetBroken(dest);
      const p: Installed = { manifest, dir: dest, builtin: false, runtime: null, error: null };
      this.installed.set(id, p);
      if (this.isEnabled(p)) await this.activate(p);
      return { plugin: this.adminInfo(p), updated: !!existing };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  /** Stops a plugin added by the administrator and deletes its folder. Its settings stay, for a later reinstall. */
  async uninstall(id: string) {
    const root = this.requireInstall();
    const p = this.installed.get(id);
    if (!p) throw notFound();
    if (p.builtin || path.dirname(path.resolve(p.dir)) !== root) {
      throw new HttpError(409, "builtin_plugin", t("plugins.installError.builtinUninstall"));
    }
    await this.deactivate(p);
    this.installed.delete(id);
    if (this.row(id)) this.db.update(plugins).set({ enabled: false }).where(eq(plugins.id, id)).run();
    fs.rmSync(p.dir, { recursive: true, force: true });
  }

  /**
   * Looks at the plugin folders again, for plugins copied or removed by hand: new folders are read (and started if
   * they were on before), plugins whose folder is gone are stopped, and those whose version changed are restarted.
   */
  async rescan(): Promise<{ added: string[]; updated: string[]; removed: string[] }> {
    const out = { added: [] as string[], updated: [] as string[], removed: [] as string[] };
    for (const p of [...this.installed.values()]) {
      if (p.builtin) continue;
      if (!fs.existsSync(path.join(p.dir, "manifest.json"))) {
        await this.deactivate(p);
        this.installed.delete(p.manifest.id);
        out.removed.push(p.manifest.id);
        continue;
      }
      let manifest: PluginManifest;
      try {
        manifest = this.readManifest(p.dir);
      } catch {
        continue; // Half copied, perhaps: it keeps running as it was.
      }
      if (manifest.id !== p.manifest.id || manifest.version === p.manifest.version) continue;
      const wasOn = !!p.runtime;
      await this.deactivate(p);
      p.manifest = manifest;
      if (wasOn) await this.activate(p);
      out.updated.push(manifest.id);
    }
    this.broken.length = 0;
    const known = new Set([...this.installed.values()].map((p) => p.dir));
    for (const { path: root, builtin } of this.opts.dirs) {
      for (const dir of this.folders(root)) {
        if (known.has(dir)) continue;
        const p = this.load(dir, builtin);
        if (!p) continue;
        out.added.push(p.manifest.id);
        if (this.isEnabled(p)) await this.activate(p);
      }
    }
    return out;
  }

  private forgetBroken(dir: string) {
    const kept = this.broken.filter((b) => b.dir !== dir);
    this.broken.splice(0, this.broken.length, ...kept);
  }

  /** Turns a plugin on or off and / or changes its settings; a running plugin restarts with the new settings. */
  async update(id: string, input: { enabled?: boolean; values?: Record<string, string | number | boolean | null> }) {
    const p = this.installed.get(id);
    if (!p) throw notFound();
    const settings = { ...(this.row(id)?.settings ?? {}) };
    for (const [key, v] of Object.entries(input.values ?? {})) {
      const s = p.manifest.settings.find((x) => x.key === key);
      if (!s) throw new HttpError(400, "invalid_setting", t("error.unknownSetting", { key }));
      if (v === null) delete settings[key];
      else if (s.type === "password") settings[key] = this.encrypt(String(this.checkValue(s, v)));
      else settings[key] = this.checkValue(s, v);
    }
    const enabled = input.enabled ?? this.isEnabled(p);
    this.db
      .insert(plugins)
      .values({ id, enabled, settings, updatedAt: new Date() })
      .onConflictDoUpdate({ target: plugins.id, set: { enabled, settings, updatedAt: new Date() } })
      .run();
    await this.deactivate(p);
    p.error = null;
    if (enabled) await this.activate(p);
  }

  // --- Accounts on other services -----------------------------------------------------------------

  /** Plugins that keep an account of the user on another service, and that account. */
  userAccounts(userId: string): ConnectedAccount[] {
    const out: ConnectedAccount[] = [];
    for (const p of this.installed.values()) {
      const spec = p.runtime?.account;
      if (!spec) continue;
      let account: string | null = null;
      try {
        account = spec.describe(userId);
      } catch (e) {
        this.opts.log.warn(`Plugin ${p.manifest.id}: describing an account failed: ${e instanceof Error ? e.message : e}`);
      }
      out.push({ pluginId: p.manifest.id, name: localized(p.manifest.name), account });
    }
    return out;
  }

  async disconnectAccount(pluginId: string, userId: string) {
    const spec = this.installed.get(pluginId)?.runtime?.account;
    if (!spec) throw notFound();
    await spec.disconnect(userId);
  }

  // --- Browser side -----------------------------------------------------------------------------

  /** Every installed plugin's blocks (so pages keep them even when a plugin is off), and the enabled ones' code. */
  clientList(): ClientPluginInfo[] {
    return [...this.installed.values()].map((p) => {
      const enabled = !!p.runtime;
      return {
        id: p.manifest.id,
        name: localized(p.manifest.name),
        version: p.manifest.version,
        enabled,
        clientUrl: enabled && p.manifest.client ? `/api/plugins/${p.manifest.id}/client.js?v=${encodeURIComponent(p.manifest.version)}` : null,
        blocks: p.manifest.blocks.map(localizeBlock),
        propertyTypes: p.manifest.propertyTypes.map(localizePropertyType),
        formulaFunctions: p.runtime?.formulas.map((f) => f.info) ?? [],
      };
    });
  }

  /** A column type of an enabled plugin. */
  propertyType(pluginId: string, typeId: string) {
    const p = this.installed.get(pluginId);
    return p?.runtime ? p.manifest.propertyTypes.find((x) => x.id === typeId) : undefined;
  }

  /** The browser code of an enabled plugin. */
  clientFile(id: string): string | null {
    const p = this.installed.get(id);
    if (!p?.runtime || !p.manifest.client) return null;
    return this.resolveFile(p.dir, p.manifest.client);
  }

  /**
   * A static file of an enabled plugin's `assets/` folder (a library, a stylesheet, images…), with its content type;
   * null when there is none or the type isn't one served.
   */
  assetFile(id: string, rest: string): { file: string; contentType: string } | null {
    const p = this.installed.get(id);
    if (!p?.runtime) return null;
    const contentType = ASSET_TYPES[path.extname(rest).toLowerCase()];
    if (!contentType) return null;
    const root = path.join(p.dir, "assets");
    const file = path.resolve(root, rest);
    if (!file.startsWith(root + path.sep)) return null;
    try {
      if (!fs.statSync(file).isFile()) return null;
    } catch {
      return null;
    }
    return { file, contentType };
  }

  /** Serves /api/plugins/<id>/<path> from the plugin's routes. */
  async handle(id: string, rest: string, req: FastifyRequest, reply: FastifyReply) {
    const p = this.installed.get(id);
    if (!p?.runtime) throw notFound();
    const parts = rest.split("?")[0]!.split("/").filter(Boolean).map(decodeURIComponent);
    for (const route of p.runtime.routes) {
      if (route.method !== req.method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const ok = route.parts.every((seg, i) => (seg.startsWith(":") ? ((params[seg.slice(1)] = parts[i]!), true) : seg === parts[i]));
      if (!ok) continue;
      if (!route.public && !req.user) throw unauthorized();
      const u = req.user;
      const result = await route.handler({
        user: u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null,
        params,
        query: (req.query ?? {}) as Record<string, string>,
        body: req.body,
        headers: req.headers,
      });
      if (result instanceof PluginRedirect) return reply.redirect(result.url);
      if (result instanceof PluginStream) {
        const stream = result.data;
        // The browser left (closed the panel, stopped): the plugin stops too (and its request to another service).
        reply.raw.on("close", () => {
          if (!stream.destroyed) stream.destroy();
        });
        stream.on("error", (e) => this.opts.log.warn(`Plugin ${id}: stream: ${e instanceof Error ? e.message : e}`));
        return reply
          .header("content-type", result.contentType)
          .header("cache-control", "no-store")
          .header("x-accel-buffering", "no")
          .header("x-content-type-options", "nosniff")
          .send(stream);
      }
      if (result instanceof PluginBinary) {
        const inline = INLINE_PLUGIN_TYPES.has(result.contentType);
        return reply
          .header("content-type", inline ? result.contentType : "application/octet-stream")
          .header("content-disposition", inline ? "inline" : "attachment")
          .header("x-content-type-options", "nosniff")
          .header("content-security-policy", "default-src 'none'; sandbox")
          .header("cache-control", "private, max-age=3600")
          .send(result.data);
      }
      return reply.send(result ?? { ok: true });
    }
    throw notFound();
  }
}
