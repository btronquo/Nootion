import type { FastifyPluginAsync } from "fastify";
import { and, asc, eq, isNull } from "drizzle-orm";
import { instanceSettingsInput, type AdminSite } from "@nootion/shared";
import { pages, publicLinks } from "../db/schema.js";
import { siteInfo } from "../sites.js";
import { isExpired } from "../public-access.js";
import { parseBody, requireAdmin, requireUser } from "../http.js";
import { getInstanceSettings, saveInstanceSettings } from "../settings.js";
import { audit, changedKeys, settingsTarget } from "../audit.js";
import { getSigningSecret, newSigningSecret, removeSigningSecret } from "../webhook-signing.js";

/** Server-wide choices, set by administrators. */
export const settingsRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  app.get("/admin/settings", async (req) => {
    requireAdmin(req);
    return { settings: getInstanceSettings(db) };
  });

  app.put("/admin/settings", async (req) => {
    requireAdmin(req);
    // Settings left out keep their value: a form that only knows some of them doesn't reset the others.
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const before = getInstanceSettings(db);
    // The logo and the fonts are files, changed through their own routes (routes/branding.ts, routes/fonts.ts).
    const settings = saveInstanceSettings(
      db,
      parseBody(instanceSettingsInput, { ...before, ...body, logo: before.logo, customFonts: before.customFonts, pageFont: before.pageFont }),
    );
    const keys = changedKeys(before, settings);
    // Values are kept here: none of these is a secret, and "guests forbidden" says more than "allowGuests changed".
    const values = Object.fromEntries(keys.map((k) => [k, settings[k as keyof typeof settings]]));
    if (keys.length) audit(db, req, { action: "settings.changed", target: settingsTarget("server"), details: { keys, values } });
    return { settings };
  });

  // The pages published as mini-sites, for "Administration › Mini-sites".
  app.get("/admin/sites", async (req) => {
    requireAdmin(req);
    const rows = db
      .select({ link: publicLinks, title: pages.title, icon: pages.icon })
      .from(publicLinks)
      .innerJoin(pages, eq(pages.id, publicLinks.pageId))
      .where(and(eq(publicLinks.site, true), isNull(pages.deletedAt)))
      .orderBy(asc(pages.title))
      .all();
    const sites: AdminSite[] = rows.map(({ link, title, icon }) => ({
      pageId: link.pageId,
      title: link.siteTitle || title,
      icon,
      url: siteInfo(db, app.config.appUrl, link).url,
      domain: link.siteDomain,
      hasPassword: !!link.passwordHash,
      expired: isExpired(link),
    }));
    return { sites };
  });

  // The secret webhooks are signed with: administrators see it, to give it to the services that receive them.
  app.get("/admin/webhook-secret", async (req) => {
    requireAdmin(req);
    return { secret: getSigningSecret(db, app.config.appSecret) };
  });

  // A new secret replaces the old one: the receivers have to be given it again.
  app.post("/admin/webhook-secret", async (req) => {
    requireAdmin(req);
    const secret = newSigningSecret(db, app.config.appSecret);
    audit(db, req, { action: "settings.webhook_secret_created", target: settingsTarget("server") });
    return { secret };
  });

  app.delete("/admin/webhook-secret", async (req) => {
    requireAdmin(req);
    removeSigningSecret(db);
    audit(db, req, { action: "settings.webhook_secret_removed", target: settingsTarget("server") });
    return { ok: true };
  });

  // What the button editor tells people about webhooks: whether they may reach the local network, and be signed.
  app.get("/buttons/webhook-policy", async (req) => {
    requireUser(req);
    return { privateNetworks: getInstanceSettings(db).webhookPrivateNetworks, signing: !!getSigningSecret(db, app.config.appSecret) };
  });
};
