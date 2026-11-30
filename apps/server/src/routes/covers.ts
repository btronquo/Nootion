import type { FastifyPluginAsync } from "fastify";
import { coverImportInput, coverPickInput, coverSearchQuery, coverSearchSettingsInput, type CoverPick } from "@nootion/shared";
import { parseBody, requireAdmin, requireUser } from "../http.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { attachImage, downloadImage, pickPhoto } from "../covers.js";
import { audit, changedKeys, settingsTarget } from "../audit.js";

/** Largest cover copied from a library or a link, in bytes. */
const coverMaxBytes = (maxUploadMb: number) => Math.min(maxUploadMb, 25) * 1024 * 1024;

/** Page covers found in photo libraries: settings (administrators), search, and choosing a photo. */
export const coverRoutes: FastifyPluginAsync = async (app) => {
  const { db, coverSearch } = app;
  const dataDir = app.config.dataDir;

  app.get("/admin/cover-search", async (req) => {
    requireAdmin(req);
    return { settings: coverSearch.get() };
  });

  app.put("/admin/cover-search", async (req) => {
    requireAdmin(req);
    const before = coverSearch.get();
    const settings = coverSearch.save(parseBody(coverSearchSettingsInput, req.body ?? {}));
    // Which settings changed, never the keys themselves.
    const keys = changedKeys(before, settings);
    if (keys.length) audit(db, req, { action: "settings.changed", target: settingsTarget("covers"), details: { keys } });
    return { settings };
  });

  app.get("/covers/sources", async (req) => {
    requireUser(req);
    return { sources: coverSearch.sources() };
  });

  app.get("/covers/search", { config: { rateLimit: { max: 40, timeWindow: "1 minute" } } }, async (req) => {
    requireUser(req);
    const { source, q, page } = parseBody(coverSearchQuery, req.query);
    return coverSearch.search(source, q, page);
  });

  app.post<{ Params: { id: string } }>(
    "/pages/:id/cover/photo",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req): Promise<CoverPick> => {
      const user = requireUser(req);
      const { page } = requirePageRole(db, user.id, req.params.id, "editor");
      assertUnlocked(page);
      const input = parseBody(coverPickInput, req.body);
      const pick = await pickPhoto(coverSearch, db, dataDir, coverMaxBytes(app.config.maxUploadMb), { pageId: page.id, userId: user.id, ...input });
      if (pick.copied) app.extractor.wake();
      return pick;
    },
  );

  // A pasted link is copied too, so that the cover shows offline; the picker keeps the link when this fails.
  app.post<{ Params: { id: string } }>(
    "/pages/:id/cover/import",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req): Promise<CoverPick> => {
      const user = requireUser(req);
      const { page } = requirePageRole(db, user.id, req.params.id, "editor");
      assertUnlocked(page);
      const { url } = parseBody(coverImportInput, req.body);
      const image = await downloadImage(url, coverMaxBytes(app.config.maxUploadMb), coverSearch.allowPrivate);
      const name =
        decodeURIComponent(new URL(url).pathname.split("/").pop() || "cover")
          .replace(/[\\/\r\n]/g, "_")
          .replace(/\.[a-z0-9]{2,5}$/i, "")
          .slice(0, 100) || "cover";
      const cover = await attachImage(db, dataDir, { pageId: page.id, userId: user.id, filename: `${name}${image.ext}`, data: image.data, mime: image.mime });
      app.extractor.wake();
      return { cover, credit: null, copied: true };
    },
  );
};
