import fs from "node:fs";
import path from "node:path";
import yazl from "yazl";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const SERVER = (version: string) => `
export function activate(nootion) {
  nootion.route("GET", "/version", () => ({ version: "${version}", greeting: nootion.settings.greeting }));
}
`;

const manifest = (version: string, extra: object = {}) =>
  JSON.stringify({
    id: "hello",
    name: { en: "Hello", fr: "Bonjour" },
    version,
    server: "server.js",
    client: "client.js",
    settings: [{ key: "greeting", label: "Greeting", type: "text", default: "hi" }],
    ...extra,
  });

type Entry = string | Buffer | { data: string; mode: number };

function zip(entries: Record<string, Entry>): Promise<Buffer> {
  const z = new yazl.ZipFile();
  for (const [name, e] of Object.entries(entries)) {
    if (typeof e === "object" && !Buffer.isBuffer(e)) z.addBuffer(Buffer.from(e.data), name, { mode: e.mode });
    else z.addBuffer(Buffer.isBuffer(e) ? e : Buffer.from(e), name);
  }
  z.end();
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    z.outputStream.on("data", (c: Buffer) => chunks.push(c));
    z.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

/** A plugin archive, its files in a folder as when a folder is zipped. */
const plugin = (version: string, files: Record<string, Entry> = {}) =>
  zip({
    "hello/manifest.json": manifest(version),
    "hello/server.js": SERVER(version),
    "hello/client.js": "export function activate() {}",
    "__MACOSX/hello/._server.js": "junk",
    ...files,
  });

function upload(who: Client, data: Buffer, filename = "plugin.zip") {
  const boundary = "----nootion-plugin";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/zip\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return who.request("POST", "/api/admin/plugins/install", body, { "content-type": `multipart/form-data; boundary=${boundary}` });
}

let app: FastifyInstance;
let boris: Client;
let dataDir = "";

async function start(env: Record<string, string> = {}) {
  app = await makeApp((d) => {
    dataDir = d;
  }, env);
  boris = await setupAdmin(app);
}
afterEach(() => app.close());

const pluginsDir = () => path.join(dataDir, "plugins");

describe("installing plugins from a .zip", () => {
  it("installs without restarting, then updates in place keeping the settings", async () => {
    await start();
    const before = (await boris.get("/api/admin/plugins")).json();
    expect(before).toMatchObject({ canInstall: true, folder: pluginsDir(), desktop: false });

    const res = await upload(boris, await plugin("1.0.0"));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ updated: false, plugin: { id: "hello", name: "Bonjour", version: "1.0.0", enabled: false, builtin: false } });
    expect(fs.readdirSync(pluginsDir())).toEqual(["hello"]);
    expect(fs.existsSync(path.join(pluginsDir(), "hello", "__MACOSX"))).toBe(false);
    expect((await boris.get("/api/admin/plugins")).json().plugins.some((p: { id: string }) => p.id === "hello")).toBe(true);

    // Off until turned on, then it runs at once.
    expect((await boris.get("/api/plugins/hello/version")).statusCode).toBe(404);
    await boris.patch("/api/admin/plugins/hello", { enabled: true, values: { greeting: "salut" } });
    expect((await boris.get("/api/plugins/hello/version")).json()).toEqual({ version: "1.0.0", greeting: "salut" });
    expect((await boris.get("/api/plugins")).json().plugins.find((p: { id: string }) => p.id === "hello").clientUrl).toContain("v=1.0.0");

    // A new version replaces the folder (old files go), restarts the plugin and keeps its settings.
    fs.writeFileSync(path.join(pluginsDir(), "hello", "stale.txt"), "old");
    const up = await upload(boris, await plugin("1.1.0"));
    expect(up.statusCode, up.body).toBe(200);
    expect(up.json()).toMatchObject({ updated: true, plugin: { version: "1.1.0", enabled: true } });
    expect((await boris.get("/api/plugins/hello/version")).json()).toEqual({ version: "1.1.0", greeting: "salut" });
    expect(fs.existsSync(path.join(pluginsDir(), "hello", "stale.txt"))).toBe(false);
    // Nothing left aside.
    expect(fs.readdirSync(pluginsDir())).toEqual(["hello"]);

    const log = (await boris.get("/api/admin/audit?category=settings")).json();
    expect(JSON.stringify(log)).toContain("plugin_updated");
  });

  it("accepts a manifest at the archive's root", async () => {
    await start();
    const res = await upload(boris, await zip({ "manifest.json": manifest("2.0.0", { server: undefined, client: undefined }) }));
    expect(res.statusCode, res.body).toBe(200);
    expect(fs.existsSync(path.join(pluginsDir(), "hello", "manifest.json"))).toBe(true);
  });

  it("refuses unsafe or invalid archives, and leaves nothing behind", async () => {
    await start();
    const cases: [Buffer, number, string][] = [
      [Buffer.from("not a zip at all"), 400, "not_zip"],
      [await zip({ "readme.txt": "no manifest" }), 400, "no_manifest"],
      [await zip({ "a/manifest.json": manifest("1.0.0"), "b/manifest.json": manifest("1.0.0") }), 400, "no_manifest"],
      [await zip({ "manifest.json": '{"id": "Bad Id", "name": "x", "version": "1"}' }), 400, "invalid_manifest"],
      [await zip({ "manifest.json": "{ not json" }), 400, "invalid_manifest"],
      [await zip({ "manifest.json": manifest("1.0.0", { server: "../outside.js", client: undefined }) }), 400, "invalid_manifest"],
      [await zip({ "manifest.json": manifest("1.0.0") }), 400, "invalid_manifest"], // server.js missing
      [await zip({ "manifest.json": manifest("1.0.0", { id: "embed", server: undefined, client: undefined }) }), 409, "builtin_plugin"],
      // A link (Unix mode) could point anywhere on the server.
      [
        await zip({ "manifest.json": manifest("1.0.0", { server: undefined, client: undefined }), evil: { data: "/etc/passwd", mode: 0o120777 } }),
        400,
        "unsafe_archive",
      ],
    ];
    // yazl refuses unsafe names: the entry is renamed in the archive's bytes (names aren't covered by checksums).
    const raw = await zip({ "manifest.json": manifest("1.0.0", { server: undefined, client: undefined }), zzzzzzzzzzzzz: "x" });
    cases.push([Buffer.from(raw.toString("latin1").replaceAll("zzzzzzzzzzzzz", "../../evil.js"), "latin1"), 400, "unsafe_archive"]);

    for (const [data, status, code] of cases) {
      const res = await upload(boris, data);
      expect([res.statusCode, res.json().error], res.body).toEqual([status, code]);
    }
    expect(fs.readdirSync(pluginsDir())).toEqual([]);
    expect(fs.existsSync(path.join(dataDir, "evil.js"))).toBe(false);
  });

  it("refuses archives that grow too large once unpacked", async () => {
    await start();
    // 120 MB of zeros compresses to a few hundred KB.
    const big = Buffer.alloc(120 * 1024 * 1024);
    const res = await upload(boris, await zip({ "manifest.json": manifest("1.0.0", { server: undefined, client: undefined }), "big.bin": big }));
    expect([res.statusCode, res.json().error]).toEqual([400, "too_large"]);
    expect(fs.readdirSync(pluginsDir())).toEqual([]);
  }, 30_000);

  it("is for administrators only, and can be turned off with PLUGIN_INSTALL=off", async () => {
    await start();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await upload(alice, await plugin("1.0.0"))).statusCode).toBe(403);
    expect((await alice.post("/api/admin/plugins/rescan")).statusCode).toBe(403);
    expect((await alice.delete("/api/admin/plugins/hello")).statusCode).toBe(403);
    await app.close();

    await start({ PLUGIN_INSTALL: "off" });
    expect((await boris.get("/api/admin/plugins")).json().canInstall).toBe(false);
    const res = await upload(boris, await plugin("1.0.0"));
    expect([res.statusCode, res.json().error]).toEqual([403, "plugin_install_off"]);
    expect(fs.existsSync(path.join(pluginsDir(), "hello"))).toBe(false);
  });

  it("uninstalls a plugin: stopped, folder deleted, settings kept for a reinstall", async () => {
    await start();
    await upload(boris, await plugin("1.0.0"));
    await boris.patch("/api/admin/plugins/hello", { enabled: true, values: { greeting: "salut" } });
    expect((await boris.delete("/api/admin/plugins/embed")).statusCode).toBe(409);
    expect((await boris.delete("/api/admin/plugins/nope")).statusCode).toBe(404);

    expect((await boris.delete("/api/admin/plugins/hello")).statusCode).toBe(200);
    expect(fs.existsSync(path.join(pluginsDir(), "hello"))).toBe(false);
    expect((await boris.get("/api/plugins/hello/version")).statusCode).toBe(404);
    expect((await boris.get("/api/admin/plugins")).json().plugins.some((p: { id: string }) => p.id === "hello")).toBe(false);

    // Reinstalled: off again, its settings back.
    const res = await upload(boris, await plugin("1.0.0"));
    expect(res.json().plugin).toMatchObject({ enabled: false, values: { greeting: "salut" } });
  });

  it("looks for plugins copied or removed by hand, without restarting", async () => {
    await start();
    const dir = path.join(pluginsDir(), "by-hand");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), manifest("1.0.0"));
    fs.writeFileSync(path.join(dir, "server.js"), SERVER("1.0.0"));
    fs.writeFileSync(path.join(dir, "client.js"), "export function activate() {}");

    let res = (await boris.post("/api/admin/plugins/rescan")).json();
    expect(res).toMatchObject({ added: ["hello"], updated: [], removed: [] });
    await boris.patch("/api/admin/plugins/hello", { enabled: true });
    expect((await boris.get("/api/plugins/hello/version")).json().version).toBe("1.0.0");

    // A new version copied over the old one.
    fs.writeFileSync(path.join(dir, "manifest.json"), manifest("1.2.0"));
    fs.writeFileSync(path.join(dir, "server.js"), SERVER("1.2.0"));
    res = (await boris.post("/api/admin/plugins/rescan")).json();
    expect(res).toMatchObject({ added: [], updated: ["hello"], removed: [] });
    expect((await boris.get("/api/plugins/hello/version")).json().version).toBe("1.2.0");

    // Nothing new: nothing changes.
    expect((await boris.post("/api/admin/plugins/rescan")).json()).toMatchObject({ added: [], updated: [], removed: [] });

    fs.rmSync(dir, { recursive: true });
    res = (await boris.post("/api/admin/plugins/rescan")).json();
    expect(res).toMatchObject({ added: [], updated: [], removed: ["hello"] });
    expect((await boris.get("/api/plugins/hello/version")).statusCode).toBe(404);
  });
});
