import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import {
  BUILTIN_FONTS,
  CUSTOM_FONTS_MAX,
  defaultFontInput,
  FONT_MAX_BYTES,
  fontFileExtension,
  fontNameSchema,
  localFontInput,
  renameFontInput,
  t,
  type CustomFont,
} from "@nootion/shared";
import { HttpError, notFound, parseBody, requireAdmin } from "../http.js";
import { getInstanceSettings, saveInstanceSettings } from "../settings.js";
import { FONT_MIME, fontsDir, getPageFonts, removeUnusedFontFiles } from "../fonts.js";
import { audit, settingsTarget } from "../audit.js";

const newId = () => `font-${randomBytes(8).toString("hex")}`;

/** A name from the file's: "Inter-Regular.woff2" gives "Inter Regular". */
function nameFromFile(filename: string): string {
  const base = path
    .basename(filename)
    .replace(/\.[^.]+$/, "")
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return base || "Font";
}

/** The fonts of pages: read by every page (public ones too), changed by administrators. */
export const fontRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  const dataDir = app.config.dataDir;

  const save = (customFonts: CustomFont[], pageFont?: string) => {
    const before = getInstanceSettings(db);
    saveInstanceSettings(db, { ...before, customFonts, pageFont: pageFont ?? before.pageFont });
    removeUnusedFontFiles(
      dataDir,
      customFonts.map((f) => f.file),
    );
    return { fonts: getPageFonts(db) };
  };
  const logChange = (req: Parameters<typeof requireAdmin>[0], keys: string[], details: Record<string, unknown> = {}) =>
    audit(db, req, { action: "settings.changed", target: settingsTarget("fonts"), details: { keys, ...details } });

  app.get("/fonts", async () => ({ fonts: getPageFonts(db) }));

  // Public, like the pages that show them. Each upload has its own name: browsers may keep it for good.
  app.get<{ Params: { file: string } }>("/fonts/:file", async (req, reply) => {
    const { file } = req.params;
    if (!getInstanceSettings(db).customFonts.some((f) => f.file === file)) throw notFound();
    const full = path.join(fontsDir(dataDir), file);
    if (!fs.existsSync(full)) throw notFound();
    return reply
      .header("Content-Type", FONT_MIME[path.extname(file)] ?? "application/octet-stream")
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .header("Access-Control-Allow-Origin", "*")
      .send(fs.createReadStream(full));
  });

  // A font file (woff2, woff, ttf or otf); its name comes from the "name" field, or from the file's name.
  app.post("/admin/fonts", async (req) => {
    requireAdmin(req);
    const fonts = getInstanceSettings(db).customFonts;
    if (fonts.length >= CUSTOM_FONTS_MAX) throw new HttpError(400, "too_many_fonts", t("error.tooManyFonts", { max: CUSTOM_FONTS_MAX }));
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of file.file) {
      size += chunk.length;
      if (size > FONT_MAX_BYTES) throw new HttpError(413, "too_large", t("error.fontTooLarge"));
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    // The type comes from the file content, not from its name or what the browser claims.
    const ext = fontFileExtension(data.subarray(0, 4));
    if (!ext) throw new HttpError(400, "bad_font", t("error.fontFormat"));
    const field = file.fields.name;
    const given = field && !Array.isArray(field) && field.type === "field" ? String(field.value) : "";
    const name = parseBody(fontNameSchema, given.trim() || nameFromFile(file.filename));
    const id = newId();
    const dir = fontsDir(dataDir);
    fs.mkdirSync(dir, { recursive: true });
    const stored = `${id}.${ext}`;
    fs.writeFileSync(path.join(dir, stored), data);
    const res = save([...fonts, { id, name, file: stored }]);
    logChange(req, ["customFonts"], { added: name });
    return { ...res, id };
  });

  // A font installed on the readers' computers: only its name, found by the browser.
  app.post("/admin/fonts/local", async (req) => {
    requireAdmin(req);
    const { name } = parseBody(localFontInput, req.body);
    const fonts = getInstanceSettings(db).customFonts;
    if (fonts.length >= CUSTOM_FONTS_MAX) throw new HttpError(400, "too_many_fonts", t("error.tooManyFonts", { max: CUSTOM_FONTS_MAX }));
    const id = newId();
    const res = save([...fonts, { id, name, file: null }]);
    logChange(req, ["customFonts"], { added: name });
    return { ...res, id };
  });

  app.patch<{ Params: { id: string } }>("/admin/fonts/:id", async (req) => {
    requireAdmin(req);
    const { name } = parseBody(renameFontInput, req.body);
    const fonts = getInstanceSettings(db).customFonts;
    if (!fonts.some((f) => f.id === req.params.id)) throw notFound();
    const res = save(fonts.map((f) => (f.id === req.params.id ? { ...f, name } : f)));
    logChange(req, ["customFonts"]);
    return res;
  });

  // Pages that chose it show the server's default; the default goes back to Sans if it was this one.
  app.delete<{ Params: { id: string } }>("/admin/fonts/:id", async (req) => {
    requireAdmin(req);
    const s = getInstanceSettings(db);
    const font = s.customFonts.find((f) => f.id === req.params.id);
    if (!font) throw notFound();
    const res = save(
      s.customFonts.filter((f) => f.id !== font.id),
      s.pageFont === font.id ? "sans" : undefined,
    );
    logChange(req, ["customFonts"], { removed: font.name });
    return res;
  });

  app.put("/admin/fonts/default", async (req) => {
    requireAdmin(req);
    const { font } = parseBody(defaultFontInput, req.body);
    const s = getInstanceSettings(db);
    if (!(BUILTIN_FONTS as readonly string[]).includes(font) && !s.customFonts.some((f) => f.id === font)) throw notFound();
    const res = save(s.customFonts, font);
    if (s.pageFont !== font) logChange(req, ["pageFont"], { values: { pageFont: font } });
    return res;
  });
};
