import { randomUUID } from "node:crypto";
import { and, eq, like, ne, or, sql } from "drizzle-orm";
import {
  COPIED_COVER_SOURCES,
  COVER_SOURCES,
  coverSearchSettingsInput,
  t,
  type CoverCredit,
  type CoverPhoto,
  type CoverPick,
  type CoverSearchResult,
  type CoverSearchSettings,
  type CoverSearchSettingsInput,
  type CoverSource,
} from "@nootion/shared";
import type { Db } from "./db/index.js";
import { attachments, coverSearchSettings, pageSnapshots, pages } from "./db/schema.js";
import { fileStore } from "./files.js";
import { HttpError } from "./http.js";
import { IMAGE_MIME, imageExtension } from "./images.js";
import { outboundRequest, PrivateAddressError } from "./net.js";
import { decryptSecret, encryptSecret, secretKey } from "./secrets.js";

/**
 * Page covers found in photo libraries (Openverse, Unsplash, Pexels). The browser only talks to Nootion: searches go
 * through the server, so the libraries' keys never leave it, and answers are kept a while so that the same search
 * doesn't spend the libraries' quotas again. A chosen photo is copied into the page's files (see COPIED_COVER_SOURCES).
 */

const ROW = "default";
const PER_PAGE = 24;
const CACHE_MS = 60 * 60 * 1000;
const CACHE_MAX = 300;
const USER_AGENT = "Nootion";
/** Utm marks Unsplash asks for on links back to it. */
const UTM = "utm_source=nootion&utm_medium=referral";

/** The libraries' addresses: replaced by local stand-ins in tests (which may then be on the local network). */
export interface CoverEndpoints {
  openverse: string;
  unsplash: string;
  pexels: string;
}
const DEFAULT_ENDPOINTS: CoverEndpoints = { openverse: "https://api.openverse.org", unsplash: "https://api.unsplash.com", pexels: "https://api.pexels.com" };

/** A photo as read from its library: what to show, what to download, and who to thank. */
interface LibraryPhoto extends CoverPhoto {
  /** A large version, to copy or link as the cover. */
  full: string;
  /** Unsplash: the address to call when the photo is used (required by its rules). */
  track?: string;
}

const https = (u: unknown): string | null => (typeof u === "string" && u.length <= 2048 && /^https:\/\/\S+$/.test(u) ? u : null);
/** Addresses of images, read by the server or shown by the browser (credit links must be https, see coverCreditSchema). */
const web = (u: unknown): string | null => (typeof u === "string" && u.length <= 2048 && /^https?:\/\/\S+$/.test(u) ? u : null);
const text = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const withUtm = (u: string) => `${u}${u.includes("?") ? "&" : "?"}${UTM}`;

/** "CC BY-SA 4.0", "CC0 1.0", "Public Domain Mark", from Openverse's licence code and version. */
export function licenceName(code: string, version: string): string {
  const c = code.toLowerCase();
  if (c === "pdm") return "Public Domain Mark";
  if (c === "cc0") return `CC0${version ? ` ${version}` : ""}`;
  return `CC ${c.toUpperCase()}${version ? ` ${version}` : ""}`;
}

type Json = Record<string, unknown>;

function openversePhoto(r: Json): LibraryPhoto | null {
  const id = text(r.id, 100);
  const full = web(r.url);
  const thumb = web(r.thumbnail) ?? full;
  if (!id || !full || !thumb) return null;
  return {
    source: "openverse",
    id,
    thumb,
    full,
    width: num(r.width),
    height: num(r.height),
    alt: text(r.title),
    credit: {
      source: "openverse",
      author: text(r.creator) || text(r.provider) || "Openverse",
      authorUrl: https(r.creator_url),
      url: https(r.foreign_landing_url) ?? `https://openverse.org/image/${id}`,
      license: r.license ? licenceName(text(r.license, 20), text(r.license_version, 10)) : null,
      licenseUrl: https(r.license_url),
    },
  };
}

function unsplashPhoto(r: Json): LibraryPhoto | null {
  const urls = (r.urls ?? {}) as Json;
  const links = (r.links ?? {}) as Json;
  const user = (r.user ?? {}) as Json;
  const userLinks = (user.links ?? {}) as Json;
  const id = text(r.id, 100);
  const raw = web(urls.raw);
  const thumb = web(urls.small) ?? web(urls.thumb);
  const page = https(links.html);
  if (!id || !raw || !thumb || !page) return null;
  const profile = https(userLinks.html);
  return {
    source: "unsplash",
    id,
    thumb,
    // Wide enough for a cover on a large screen, without the original's full size.
    full: `${raw}${raw.includes("?") ? "&" : "?"}w=2400&fit=max&q=80&fm=jpg`,
    track: web(links.download_location) ?? undefined,
    width: num(r.width),
    height: num(r.height),
    alt: text(r.alt_description) || text(r.description),
    credit: {
      source: "unsplash",
      author: text(user.name) || text(user.username) || "Unsplash",
      authorUrl: profile ? withUtm(profile) : null,
      url: withUtm(page),
    },
  };
}

function pexelsPhoto(r: Json): LibraryPhoto | null {
  const src = (r.src ?? {}) as Json;
  const id = r.id === undefined || r.id === null ? "" : String(r.id).slice(0, 100);
  const full = web(src.large2x) ?? web(src.original);
  const thumb = web(src.medium) ?? web(src.small) ?? full;
  const page = https(r.url);
  if (!/^\d+$/.test(id) || !full || !thumb || !page) return null;
  return {
    source: "pexels",
    id,
    thumb,
    full,
    width: num(r.width),
    height: num(r.height),
    alt: text(r.alt),
    credit: { source: "pexels", author: text(r.photographer) || "Pexels", authorUrl: https(r.photographer_url), url: page },
  };
}

/** Only what the browser needs: the large version and the tracking address stay on the server. */
const forBrowser = ({ source, id, thumb, width, height, alt, credit }: LibraryPhoto): CoverPhoto => ({ source, id, thumb, width, height, alt, credit });

export type CoverSearch = ReturnType<typeof createCoverSearch>;

export function createCoverSearch(opts: { db: Db; appSecret: string; endpoints?: Partial<CoverEndpoints>; log?: { warn: (o: unknown, msg: string) => void } }) {
  const { db } = opts;
  const key = secretKey(opts.appSecret, "nootion-cover-search");
  const endpoints = { ...DEFAULT_ENDPOINTS, ...opts.endpoints };
  // Stand-ins of tests listen on this computer.
  const allowPrivate = !!opts.endpoints;
  const cache = new Map<string, { at: number; value: unknown }>();

  const row = () => db.select().from(coverSearchSettings).where(eq(coverSearchSettings.id, ROW)).get();

  function config() {
    const parsed = coverSearchSettingsInput.safeParse(row()?.config ?? {});
    return parsed.success ? parsed.data : coverSearchSettingsInput.parse({});
  }

  function get(): CoverSearchSettings {
    const r = row();
    const c = config();
    return { openverse: c.openverse, allowNonCommercial: c.allowNonCommercial, unsplash: !!r?.unsplashKey, pexels: !!r?.pexelsKey };
  }

  /** Saves the settings; a key left out keeps the saved one, null removes it. */
  function save(input: CoverSearchSettingsInput): CoverSearchSettings {
    const parsed = coverSearchSettingsInput.parse(input);
    const old = row();
    const keep = (given: string | null | undefined, saved: string | null | undefined) =>
      given === undefined ? (saved ?? null) : given === null ? null : encryptSecret(key, given);
    const values = {
      config: { openverse: parsed.openverse, allowNonCommercial: parsed.allowNonCommercial },
      unsplashKey: keep(parsed.unsplashKey, old?.unsplashKey),
      pexelsKey: keep(parsed.pexelsKey, old?.pexelsKey),
      updatedAt: new Date(),
    };
    db.insert(coverSearchSettings)
      .values({ id: ROW, ...values })
      .onConflictDoUpdate({ target: coverSearchSettings.id, set: values })
      .run();
    // Answers read with the old settings (licences, keys) are dropped.
    cache.clear();
    return get();
  }

  /** The key of a library, decrypted; null when none is saved (or APP_SECRET changed). */
  function keyOf(source: "unsplash" | "pexels"): string | null {
    const stored = row()?.[source === "unsplash" ? "unsplashKey" : "pexelsKey"];
    return stored ? decryptSecret(key, stored) : null;
  }

  /** Libraries people may search, in the picker's order. */
  function sources(): CoverSource[] {
    const s = get();
    return COVER_SOURCES.filter((source) => (source === "openverse" ? s.openverse : s[source]));
  }

  function requireSource(source: CoverSource) {
    if (!sources().includes(source)) throw new HttpError(404, "cover_source_off", t("cover.sourceOff"));
  }

  async function call(source: CoverSource, path: string): Promise<Json> {
    const headers: Record<string, string> = { "user-agent": USER_AGENT, accept: "application/json" };
    if (source === "unsplash") {
      const k = keyOf("unsplash");
      if (!k) throw new HttpError(404, "cover_source_off", t("cover.sourceOff"));
      headers.authorization = `Client-ID ${k}`;
      headers["accept-version"] = "v1";
    } else if (source === "pexels") {
      const k = keyOf("pexels");
      if (!k) throw new HttpError(404, "cover_source_off", t("cover.sourceOff"));
      headers.authorization = k;
    }
    let res;
    try {
      res = await outboundRequest(`${endpoints[source]}${path}`, { headers, timeoutMs: 15_000, maxBytes: 5 * 1024 * 1024, maxRedirects: 2, allowPrivate });
    } catch (err) {
      opts.log?.warn({ err, source }, "cover search failed");
      throw new HttpError(502, "cover_search_failed", t("cover.searchFailed"));
    }
    if (res.status === 401 || res.status === 403) throw new HttpError(502, "cover_key_refused", t("cover.keyRefused"));
    if (res.status === 429) throw new HttpError(429, "cover_quota", t("cover.quota"));
    if (res.status === 404) throw new HttpError(404, "cover_not_found", t("cover.photoNotFound"));
    if (!res.ok) throw new HttpError(502, "cover_search_failed", t("cover.searchFailed"));
    try {
      return JSON.parse(res.body.toString("utf8")) as Json;
    } catch {
      throw new HttpError(502, "cover_search_failed", t("cover.searchFailed"));
    }
  }

  function cached<T>(k: string, make: () => Promise<T>): Promise<T> {
    const hit = cache.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value as T);
    return make().then((value) => {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(k, { at: Date.now(), value });
      return value;
    });
  }

  async function search(source: CoverSource, q: string, page = 1): Promise<CoverSearchResult> {
    requireSource(source);
    const nc = config().allowNonCommercial;
    const query = encodeURIComponent(q);
    return cached(`${source}|${nc}|${page}|${q.toLowerCase()}`, async () => {
      if (source === "openverse") {
        // Without licences that forbid commercial use, unless administrators allow them.
        const filter = nc ? "" : "&license_type=commercial";
        const body = await call(source, `/v1/images/?q=${query}&page=${page}&page_size=${PER_PAGE}&mature=false${filter}`);
        const results = Array.isArray(body.results) ? (body.results as Json[]) : [];
        const photos = results.map(openversePhoto).filter((p): p is LibraryPhoto => !!p);
        return { photos: photos.map(forBrowser), more: (num(body.page_count) ?? 0) > page };
      }
      if (source === "unsplash") {
        const body = await call(source, `/search/photos?query=${query}&page=${page}&per_page=${PER_PAGE}&orientation=landscape&content_filter=high`);
        const results = Array.isArray(body.results) ? (body.results as Json[]) : [];
        const photos = results.map(unsplashPhoto).filter((p): p is LibraryPhoto => !!p);
        return { photos: photos.map(forBrowser), more: (num(body.total_pages) ?? 0) > page };
      }
      const body = await call(source, `/v1/search?query=${query}&page=${page}&per_page=${PER_PAGE}&orientation=landscape`);
      const results = Array.isArray(body.photos) ? (body.photos as Json[]) : [];
      const photos = results.map(pexelsPhoto).filter((p): p is LibraryPhoto => !!p);
      return { photos: photos.map(forBrowser), more: !!body.next_page };
    });
  }

  /** One photo, read again from its library (the browser only sends its id). */
  async function photo(source: CoverSource, id: string): Promise<LibraryPhoto> {
    requireSource(source);
    const path =
      source === "openverse"
        ? `/v1/images/${encodeURIComponent(id)}/`
        : source === "unsplash"
          ? `/photos/${encodeURIComponent(id)}`
          : `/v1/photos/${encodeURIComponent(id)}`;
    const body = await call(source, path);
    const p = source === "openverse" ? openversePhoto(body) : source === "unsplash" ? unsplashPhoto(body) : pexelsPhoto(body);
    if (!p) throw new HttpError(404, "cover_not_found", t("cover.photoNotFound"));
    // Openverse leaves out what it doesn't let use commercially only in searches.
    if (source === "openverse" && !config().allowNonCommercial && /-nc|^nc/i.test(text(body.license, 20))) {
      throw new HttpError(403, "cover_licence", t("cover.nonCommercial"));
    }
    return p;
  }

  /** Tells Unsplash its photo was used, as its rules require. Failures are only logged. */
  function track(p: LibraryPhoto) {
    if (p.source !== "unsplash" || !p.track) return;
    const k = keyOf("unsplash");
    if (!k) return;
    outboundRequest(p.track, {
      headers: { authorization: `Client-ID ${k}`, "accept-version": "v1", "user-agent": USER_AGENT },
      timeoutMs: 10_000,
      allowPrivate,
    }).catch((err) => opts.log?.warn({ err }, "unsplash download tracking failed"));
  }

  return { get, save, sources, search, photo, track, allowPrivate };
}

/** Downloads an image (PNG, JPEG, WebP or GIF, read from its content) of at most `maxBytes`. */
export async function downloadImage(url: string, maxBytes: number, allowPrivate = false): Promise<{ data: Buffer; ext: string; mime: string }> {
  let res;
  try {
    res = await outboundRequest(url, {
      headers: { "user-agent": USER_AGENT, accept: "image/*" },
      timeoutMs: 30_000,
      maxBytes: maxBytes + 1,
      maxRedirects: 5,
      allowPrivate,
    });
  } catch (err) {
    if (err instanceof PrivateAddressError) throw new HttpError(400, "cover_private", t("cover.downloadFailed"));
    throw new HttpError(502, "cover_download_failed", t("cover.downloadFailed"));
  }
  if (!res.ok) throw new HttpError(502, "cover_download_failed", t("cover.downloadFailed"));
  if (res.body.length > maxBytes) throw new HttpError(413, "too_large", t("cover.tooLarge", { max: Math.round(maxBytes / 1024 / 1024) }));
  const ext = imageExtension(res.body);
  if (!ext) throw new HttpError(415, "cover_not_image", t("cover.notImage"));
  return { data: res.body, ext, mime: IMAGE_MIME[ext]! };
}

/** Saves an image as a file of the page, as an upload would. */
export async function attachImage(
  db: Db,
  dataDir: string,
  input: { pageId: string; userId: string; filename: string; data: Buffer; mime: string },
): Promise<string> {
  const id = randomUUID();
  await fileStore(dataDir).putBuffer(id, input.data, input.mime);
  db.insert(attachments)
    .values({ id, pageId: input.pageId, filename: input.filename, mimeType: input.mime, size: input.data.length, createdBy: input.userId })
    .run();
  return `/api/attachments/${id}`;
}

/** Chooses a photo of a library for a page: copied into its files, or linked (see COPIED_COVER_SOURCES). */
export async function pickPhoto(
  search: CoverSearch,
  db: Db,
  dataDir: string,
  maxBytes: number,
  input: { pageId: string; userId: string; source: CoverSource; id: string },
): Promise<CoverPick> {
  const p = await search.photo(input.source, input.id);
  let cover = p.full;
  const copied = COPIED_COVER_SOURCES.includes(p.source);
  if (copied) {
    const image = await downloadImage(p.full, maxBytes, search.allowPrivate);
    cover = await attachImage(db, dataDir, {
      pageId: input.pageId,
      userId: input.userId,
      filename: `${p.source}-${p.id}${image.ext}`,
      data: image.data,
      mime: image.mime,
    });
  }
  search.track(p);
  return { cover, credit: p.credit as CoverCredit, copied };
}

/**
 * Removes the file a page's cover used once the cover changed, so that covers tried and dropped don't fill the storage.
 * Kept when something else still shows it: the page's content (or its history), or another page's cover.
 */
export async function releaseCoverFile(db: Db, dataDir: string, pageId: string, oldCover: string | null, newCover: string | null) {
  const id = oldCover?.match(/^\/api\/attachments\/([0-9a-f-]{36})$/)?.[1];
  if (!id || oldCover === newCover) return;
  const file = db.select({ pageId: attachments.pageId }).from(attachments).where(eq(attachments.id, id)).get();
  if (!file || file.pageId !== pageId) return;
  const pattern = `%${id}%`;
  const inPages = db
    .select({ id: pages.id })
    .from(pages)
    .where(or(like(sql`coalesce(${pages.contentJson}, '')`, pattern), and(ne(pages.id, pageId), eq(pages.cover, oldCover!))))
    .limit(1)
    .get();
  const inHistory = db
    .select({ id: pageSnapshots.id })
    .from(pageSnapshots)
    .where(like(sql`${pageSnapshots.content}`, pattern))
    .limit(1)
    .get();
  if (inPages || inHistory) return;
  db.delete(attachments).where(eq(attachments.id, id)).run();
  await fileStore(dataDir).remove(id);
}
