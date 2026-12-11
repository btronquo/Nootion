import fs from "node:fs";
import type { FastifyPluginAsync } from "fastify";
import { t, updatePluginInput } from "@nootion/shared";
import { fileStore, streamToTemp } from "../files.js";
import { HttpError, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { audit, settingsTarget } from "../audit.js";

/** Plugins as every page sees them, their browser code, and their own API routes. */
export const pluginRoutes: FastifyPluginAsync = async (app) => {
  // Public: shared pages need the blocks and code of plugins too.
  app.get("/", async () => ({ plugins: app.plugins.clientList() }));

  // The user's accounts on other services, kept by plugins ("My account").
  app.get("/accounts", async (req) => ({ accounts: app.plugins.userAccounts(requireUser(req).id) }));
  app.delete<{ Params: { id: string } }>("/accounts/:id", async (req) => {
    await app.plugins.disconnectAccount(req.params.id, requireUser(req).id);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/:id/client.js", async (req, reply) => {
    const file = app.plugins.clientFile(req.params.id);
    if (!file) throw notFound();
    return reply.header("content-type", "text/javascript; charset=utf-8").header("cache-control", "no-cache").send(fs.createReadStream(file));
  });

  // Static files a plugin ships in its assets/ folder (public too: shared pages may need them).
  app.get<{ Params: { id: string; "*": string } }>("/:id/assets/*", async (req, reply) => {
    const asset = app.plugins.assetFile(req.params.id, req.params["*"]);
    if (!asset) throw notFound();
    return reply
      .header("content-type", asset.contentType)
      .header("x-content-type-options", "nosniff")
      .header("cache-control", "public, max-age=86400")
      .send(fs.createReadStream(asset.file));
  });

  app.all<{ Params: { id: string; "*": string } }>("/:id/*", async (req, reply) => app.plugins.handle(req.params.id, req.params["*"], req, reply));
};

export const pluginAdminRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", async (req) => {
    requireAdmin(req);
  });
  app.get("/", async () => ({
    plugins: app.plugins.adminList(),
    broken: app.plugins.broken,
    canInstall: app.plugins.canInstall,
    folder: app.plugins.installDir,
    desktop: !!app.config.desktop,
  }));

  // Installs or updates a plugin from a .zip (one file, MAX_UPLOAD_MB at most), without restarting.
  app.post("/install", async (req) => {
    if (!app.plugins.canInstall) throw new HttpError(403, "plugin_install_off", t("plugins.installError.off"));
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    const store = fileStore(app.config.dataDir);
    const tooLarge = () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: app.config.maxUploadMb }));
    const tmp = await streamToTemp(store, file.file, Infinity, tooLarge);
    try {
      if (file.file.truncated) throw tooLarge();
      const { plugin, updated } = await app.plugins.install(tmp.file);
      audit(app.db, req, {
        action: "settings.changed",
        target: settingsTarget("plugins", plugin.id),
        details: { change: updated ? "plugin_updated" : "plugin_installed", version: plugin.version },
      });
      return { plugin, updated };
    } finally {
      await fs.promises.rm(tmp.file, { force: true });
    }
  });

  // Reads the plugin folders again, after plugins were copied or removed by hand.
  app.post("/rescan", async (req) => {
    const result = await app.plugins.rescan();
    if (result.added.length || result.updated.length || result.removed.length) {
      audit(app.db, req, { action: "settings.changed", target: settingsTarget("plugins"), details: { change: "plugins_rescanned", ...result } });
    }
    return { ...result, plugins: app.plugins.adminList(), broken: app.plugins.broken };
  });

  app.delete<{ Params: { id: string } }>("/:id", async (req) => {
    await app.plugins.uninstall(req.params.id);
    audit(app.db, req, { action: "settings.changed", target: settingsTarget("plugins", req.params.id), details: { change: "plugin_uninstalled" } });
    return { ok: true };
  });
  app.patch<{ Params: { id: string } }>("/:id", async (req) => {
    const input = parseBody(updatePluginInput, req.body);
    await app.plugins.update(req.params.id, input);
    audit(app.db, req, { action: "settings.changed", target: settingsTarget("plugins", req.params.id), details: { keys: Object.keys(input).sort() } });
    return { plugin: app.plugins.adminList().find((p) => p.id === req.params.id) };
  });
};
