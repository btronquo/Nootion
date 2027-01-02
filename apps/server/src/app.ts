import { createSearchIndexer } from "./search-index.js";
import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import { createCollab, registerCollabRoute, type Collab } from "./collab.js";
import { syncMentions } from "./mentions.js";
import { attachmentRoutes } from "./routes/attachments.js";
import { pdfRoutes } from "./routes/pdf.js";
import { coverRoutes } from "./routes/covers.js";
import { createCoverSearch, type CoverEndpoints, type CoverSearch } from "./covers.js";
import { databaseRoutes } from "./routes/databases.js";
import { cleanOrphanFiles } from "./attachments.js";
import { configureFileStore, fileStore } from "./files.js";
import { DEFAULT_TRUST_PROXY, type Config } from "./config.js";
import type { Db } from "./db/index.js";
import { findSessionUser, SESSION_COOKIE } from "./auth/sessions.js";
import { HttpError, notFound, requestPath } from "./http.js";
import { guestForbidden, guestRefused, guestsAllowed, isGuest } from "./guests.js";
import { requestLocale, withLocale } from "./i18n.js";
import { t } from "@nootion/shared";
import type { UserRow } from "./users.js";
import { setupRoutes } from "./routes/setup.js";
import { desktopRoutes } from "./routes/desktop.js";
import { syncRoutes } from "./routes/sync.js";
import { authRoutes } from "./routes/auth.js";
import { groupAdminRoutes, groupRoutes } from "./routes/groups.js";
import { twoFactorRoutes } from "./routes/two-factor.js";
import { passkeyRoutes } from "./routes/passkeys.js";
import { favoriteRoutes } from "./routes/favorites.js";
import { calendarFeedRoutes, icalRoutes } from "./routes/calendar.js";
import { homeRoutes } from "./routes/home.js";
import { inboxRoutes } from "./routes/inbox.js";
import { journalRoutes } from "./routes/journal.js";
import { adminRoutes } from "./routes/admin.js";
import { invitationRoutes } from "./routes/invitations.js";
import { workspaceRoutes } from "./routes/workspaces.js";
import { pageRoutes } from "./routes/pages.js";
import { commentRoutes } from "./routes/comments.js";
import { syncedBlockRoutes } from "./routes/synced-blocks.js";
import { blockRoutes } from "./routes/blocks.js";
import { createBlockIndexer, renewCopiedBlockIds } from "./block-links.js";
import { automationRoutes } from "./routes/automations.js";
import { createAutomations, type Automations } from "./automations.js";
import { createRecurrences, type Recurrences } from "./recurrences.js";
import { recurrenceRoutes } from "./routes/recurrences.js";
import { createBackups, type Backups } from "./backups.js";
import { backupRoutes } from "./routes/backups.js";
import { mailRoutes, passwordResetRoutes } from "./routes/mail.js";
import { createMailer, type Mailer, type MailSender } from "./mail.js";
import { createSso, SCIM_PATH, type Sso } from "./sso.js";
import { ssoAdminRoutes, ssoLoginRoutes } from "./routes/sso.js";
import { scimRoutes } from "./routes/scim.js";
import { createUpdates, currentVersion, type Updates } from "./updates.js";
import { updateRoutes } from "./routes/updates.js";
import { whatsNewRoutes } from "./routes/whats-new.js";
import { createLiveEvents, liveEventRoutes, type LiveEvents } from "./events.js";
import { iconRoutes } from "./routes/icons.js";
import { libraryRoutes } from "./routes/library.js";
import { userRoutes } from "./routes/users.js";
import { publicRoutes } from "./routes/public.js";
import { pluginAdminRoutes, pluginRoutes } from "./routes/plugins.js";
import { exportRoutes } from "./routes/export.js";
import { fileImportRoutes } from "./routes/import-files.js";
import { notionRoutes } from "./routes/notion.js";
import { searchRoutes } from "./routes/search.js";
import { taskRoutes } from "./routes/tasks.js";
import { createTaskIndexer } from "./tasks.js";
import { builtinPluginsDir, PluginManager } from "./plugins.js";
import { createExtractor, type Extractor } from "./extract.js";
import { createNotifier, type Notifier, type PushSender } from "./reminders.js";
import { reminderRoutes } from "./routes/reminders.js";
import { apiTokenRoutes } from "./routes/api-tokens.js";
import { auditRoutes } from "./routes/audit.js";
import { oauthDiscoveryRoutes, oauthRoutes } from "./routes/oauth.js";
import { mcpRoutes } from "./mcp.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { publicLinks, users } from "./db/schema.js";
import { eq } from "drizzle-orm";
import { buttonRoutes, publicFormRoutes } from "./routes/buttons.js";
import { fingerprintOlderPublicForms } from "./buttons.js";
import { databaseFormRoutes, publicDatabaseFormRoutes } from "./routes/database-forms.js";
import { settingsRoutes } from "./routes/settings.js";
import { brandingRoutes } from "./routes/branding.js";
import { fontRoutes } from "./routes/fonts.js";
import { themeRoutes } from "./routes/themes.js";
import { galleryRoutes } from "./routes/gallery.js";
import { getInstanceSettings, loadAppName } from "./settings.js";
import { brandIndexHtml, brandManifest, getBranding, logoType } from "./branding.js";
import { domainUrl, previewTags, siteForHost, sitePageHtml } from "./sites.js";
import { agentAction, findTokenUser, recordActivity, tokenRefusal, withTokenScope, type TokenScope } from "./api-tokens.js";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    config: Config;
    collab: Collab;
    plugins: PluginManager;
    extractor: Extractor;
    notifier: Notifier;
    automations: Automations;
    recurrences: Recurrences;
    backups: Backups;
    mailer: Mailer;
    sso: Sso;
    updates: Updates;
    liveEvents: LiveEvents;
    coverSearch: CoverSearch;
  }
  interface FastifyRequest {
    user: UserRow | null;
    tokenScope: TokenScope | null;
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// Called by apps from anywhere, without cookies: no cross-site check.
const APP_ENDPOINTS = /^\/api\/oauth\/(token|register|revoke)$/;

/**
 * What the interface may load. Scripts: this server only (the app and its plugins). Images, media, frames and
 * requests: anywhere over http(s), since pages embed videos, maps and pictures from other sites.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' data: blob: https: http:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss: ws:",
  "frame-src https: http:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

/** Requests a personal token can make per minute. */
const TOKEN_REQUESTS_PER_MINUTE = Number(process.env.API_RATE_LIMIT ?? 300);

/** Counts requests per key over a sliding minute; false once the limit is reached. */
function rateLimiter(perMinute: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()) => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= perMinute) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    // Keys that went quiet are forgotten now and then.
    if (hits.size > 1000) for (const [k, times] of hits) if (now - times[times.length - 1]! >= 60_000) hits.delete(k);
    return true;
  };
}

export async function buildApp(opts: {
  db: Db;
  config: Config;
  logger?: boolean;
  pushSender?: PushSender;
  mailSender?: MailSender;
  /** Stand-ins of the photo libraries, in tests. */
  coverEndpoints?: Partial<CoverEndpoints>;
}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? false,
    trustProxy: opts.config.trustProxy ?? DEFAULT_TRUST_PROXY,
    bodyLimit: 5 * 1024 * 1024,
  });
  app.decorate("db", opts.db);
  // Texts say the name administrators gave the app ("Administration › Branding").
  loadAppName(opts.db);
  app.decorate("config", opts.config);
  // Attached files: the data folder, or a bucket when FILES_S3_BUCKET is set.
  configureFileStore(opts.config.dataDir, opts.config.files ?? null);
  const collab = createCollab(opts.db);
  app.decorate("collab", collab);
  collab.storeHooks.onStored = (pageId, json, editedBy) =>
    void syncMentions(app, pageId, json, editedBy).catch((err) => app.log.warn({ err }, "Couldn't send mentions"));
  // Public forms made before their steps had a fingerprint: they approve the steps their button has now.
  app.addHook("onReady", async () => void fingerprintOlderPublicForms(collab, opts.db));
  // Copies made before copied blocks got ids of their own get theirs, once.
  app.addHook("onReady", async () => {
    await renewCopiedBlockIds(opts.db, collab).catch((err) => app.log.warn({ err }, "Couldn't give copied blocks their own ids"));
  });
  app.addHook("onClose", async () => {
    collab.flushPendingStores();
    collab.closeConnections();
  });
  app.decorateRequest("user", null);
  app.decorateRequest("tokenScope", null);
  const tokenLimiter = rateLimiter(TOKEN_REQUESTS_PER_MINUTE);
  // Reads the text of attached files in the background, for search.
  const extractor = createExtractor(opts.db, opts.config.dataDir, app.log);
  app.decorate("extractor", extractor);
  app.addHook("onReady", async () => extractor.wake());
  app.addHook("onClose", async () => extractor.stop());
  // Indexes the values of database rows for search, as rows and columns change.
  const searchIndexer = createSearchIndexer(opts.db, app.log);
  app.addHook("onReady", async () => searchIndexer.wake());
  app.addHook("onClose", async () => searchIndexer.stop());
  // Reads which page holds each block, and which blocks pages cite, as their content changes (links to blocks).
  const blockIndexer = createBlockIndexer(opts.db, app.log);
  app.addHook("onReady", async () => blockIndexer.wake());
  app.addHook("onClose", async () => blockIndexer.stop());
  // Reads the to-dos of pages for "Tasks", as their content changes.
  const taskIndexer = createTaskIndexer(opts.db, app.log);
  app.addHook("onReady", async () => taskIndexer.wake());
  app.addHook("onClose", async () => taskIndexer.stop());
  // Sends reminders to the devices of their users as they fall due.
  // E-mail, once administrators set a provider.
  const mailer = createMailer({ db: opts.db, appSecret: opts.config.appSecret, appUrl: opts.config.appUrl, log: app.log, sender: opts.mailSender });
  app.decorate("mailer", mailer);
  app.decorate("coverSearch", createCoverSearch({ db: opts.db, appSecret: opts.config.appSecret, endpoints: opts.coverEndpoints, log: app.log }));
  // Single sign-on, once administrators set a provider.
  app.decorate("sso", createSso({ db: opts.db, appSecret: opts.config.appSecret, appUrl: opts.config.appUrl }));
  // Tells administrators when a newer Nootion is out.
  const updates = createUpdates({ enabled: opts.config.updateCheck ?? false, url: opts.config.updateCheckUrl ?? "", log: app.log });
  app.decorate("updates", updates);
  app.addHook("onReady", async () => updates.start());
  app.addHook("onClose", async () => updates.stop());
  app.addHook("onClose", async () => mailer.idle());
  const notifier = createNotifier(opts.db, {
    dataDir: opts.config.dataDir,
    appUrl: opts.config.appUrl,
    log: app.log,
    send: opts.pushSender,
    email: mailer.notifyLater,
  });
  app.decorate("notifier", notifier);
  app.addHook("onClose", async () => notifier.stop());
  const automationRunner = createAutomations(app);
  app.decorate("automations", automationRunner);
  app.addHook("onClose", async () => automationRunner.stop());
  const recurrenceRunner = createRecurrences(app);
  app.decorate("recurrences", recurrenceRunner);
  app.addHook("onClose", async () => recurrenceRunner.stop());
  const backupRunner = createBackups(app);
  app.decorate("backups", backupRunner);
  app.addHook("onClose", async () => backupRunner.stop());
  // Tells open tabs when the page tree changes.
  const liveEvents = createLiveEvents(opts.db);
  app.decorate("liveEvents", liveEvents);
  app.addHook("preClose", async () => liveEvents.stop());

  await app.register(cookie, { secret: opts.config.appSecret });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: opts.config.maxUploadMb * 1024 * 1024, files: 1 } });
  await app.register(websocket, { options: { maxPayload: 10 * 1024 * 1024 } });

  const https = opts.config.appUrl.startsWith("https://");
  app.addHook("onRequest", async (req, reply) => {
    // Browsers: don't guess types, don't show Nootion inside another site (clickjacking), don't tell other sites
    // which page a link was followed from (public links hold their secret in the address), stay on HTTPS.
    reply.header("x-content-type-options", "nosniff").header("referrer-policy", "same-origin");
    if (https) reply.header("strict-transport-security", "max-age=15552000");
    // Public pages and forms may be shown inside another site; the rest of Nootion may not, and the page where
    // users allow apps not even inside Nootion.
    const frames = /^\/(p|f|form)\//.test(req.url) ? null : req.url.startsWith("/oauth/") ? "'none'" : "'self'";
    if (frames) reply.header("x-frame-options", frames === "'none'" ? "DENY" : "SAMEORIGIN");
    // The interface only runs its own code and the plugins' (served by this server). Files and API answers set their own.
    if (!req.url.startsWith("/api/")) {
      const policy = opts.config.contentSecurityPolicy === false ? [] : CONTENT_SECURITY_POLICY;
      reply.header("content-security-policy", [...policy, ...(frames ? [`frame-ancestors ${frames}`] : [])].join("; "));
    }
    // The path as the router reads it (escapes decoded): the checks below must see the route that will answer.
    const routePath = requestPath(req.url);
    // CSRF: browsers always send Origin on cross-site mutations; reject those not coming from the app itself.
    if (!SAFE_METHODS.has(req.method) && routePath.startsWith("/api/") && !APP_ENDPOINTS.test(routePath)) {
      const origin = req.headers.origin;
      if (origin && origin !== opts.config.appUrl && origin !== `${req.protocol}://${req.host}`) {
        throw new HttpError(
          403,
          "bad_origin",
          withLocale(requestLocale(req), () => t("error.badOrigin")),
        );
      }
    }
    // Personal API tokens ("Authorization: Bearer nt_…"), for scripts and other apps.
    // (SCIM has its own token, checked by its routes.)
    const bearer =
      routePath.startsWith("/api/") && !routePath.startsWith(SCIM_PATH) ? /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1] : undefined;
    if (bearer) {
      const say = (key: "error.badToken" | "error.tokenNotAllowed" | "error.tokenReadOnly" | "error.tooManyRequests") =>
        withLocale(requestLocale(req), () => t(key));
      const found = findTokenUser(opts.db, bearer);
      if (!found) throw new HttpError(401, "bad_token", say("error.badToken"));
      req.user = found.user;
      const refusal = tokenRefusal(found.scope, req.method, routePath);
      if (refusal) throw new HttpError(403, `token_${refusal}`, say(refusal === "read_only" ? "error.tokenReadOnly" : "error.tokenNotAllowed"));
      if (!tokenLimiter(found.scope.tokenId)) throw new HttpError(429, "too_many_requests", say("error.tooManyRequests"));
      req.tokenScope = found.scope;
      return;
    }
    // The server calling its own API as a user (see internal.ts); only from inside the process.
    const actAs = req.headers[ACT_AS_HEADER];
    if (typeof actAs === "string" && req.headers[INTERNAL_HEADER] === INTERNAL_SECRET) {
      req.user = opts.db.select().from(users).where(eq(users.id, actAs)).get() ?? null;
      if (req.user?.disabled) req.user = null;
      return;
    }
    const token = req.cookies[SESSION_COOKIE];
    if (token) req.user = findSessionUser(opts.db, token);
  });
  // Guests: signed out while administrators have turned guests off, and refused what only members may do.
  app.addHook("onRequest", async (req) => {
    if (!isGuest(req.user)) return;
    if (!guestsAllowed(opts.db)) {
      if (req.tokenScope)
        throw new HttpError(
          401,
          "guests_off",
          withLocale(requestLocale(req), () => t("error.guestsOff")),
        );
      req.user = null;
      return;
    }
    if (req.tokenScope || guestRefused(req.method, req.url)) throw withLocale(requestLocale(req), () => guestForbidden());
  });
  // From here on (the body is parsed), t() speaks the user's language until the response is sent,
  // and permission checks stay within the token's scope for requests made with one.
  app.addHook("preValidation", (req, _reply, done) => withLocale(requestLocale(req), () => withTokenScope(req.tokenScope, done)));

  // What apps and agents change with a token is logged, for "My account".
  app.addHook("onSend", async (req, reply, payload) => {
    const scope = req.tokenScope;
    if (!scope || !req.user || reply.statusCode >= 400) return payload;
    const action = agentAction(req.method, req.routeOptions.url);
    if (!action) return payload;
    const params = req.params as { id?: string; rowId?: string; pageId?: string };
    // The page changed, or the one made (named in the answer).
    let pageId = params.rowId ?? params.pageId ?? params.id ?? null;
    // A comment thread names its page in the answer.
    if (action.startsWith("comment.") && !params.pageId && typeof payload === "string") {
      try {
        pageId = (JSON.parse(payload) as { thread?: { pageId?: string } }).thread?.pageId ?? null;
      } catch {
        pageId = null;
      }
    }
    if (action.endsWith(".create") && typeof payload === "string") {
      try {
        const body = JSON.parse(payload) as { page?: { id?: string }; database?: { id?: string }; row?: { id?: string } };
        pageId = body.page?.id ?? body.database?.id ?? body.row?.id ?? null;
      } catch {
        // Not JSON: no page named.
      }
    }
    recordActivity(opts.db, { userId: req.user.id, agent: scope.name, action, pageId });
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.code, message: err.message });
    }
    const { statusCode, message } = err as { statusCode?: number; message?: string };
    if (statusCode && statusCode < 500) {
      return reply.status(statusCode).send({ error: "request_error", message });
    }
    req.log.error(err);
    return reply.status(500).send({ error: "internal", message: withLocale(requestLocale(req), () => t("error.internal")) });
  });

  // When access may have been taken away, drop live editing sessions: clients reconnect at once
  // and go through the permission check again.
  const ACCESS_CHANGES = [
    /^\/api\/pages\/[^/]+\/(group-)?shares/,
    /^\/api\/pages\/[^/]+(\/permanent)?$/,
    /^\/api\/workspaces\/[^/]+(\/members.*|\/content)?$/,
    /^\/api\/admin\/users\//,
    // A group taken off a page, a person out of a group, a group deleted.
    /^\/api\/admin\/groups(\/|$)/,
  ];
  app.addHook("onResponse", async (req, reply) => {
    if (SAFE_METHODS.has(req.method) || reply.statusCode >= 400) return;
    const url = requestPath(req.url);
    const accountDeleted = req.method === "DELETE" && url === "/api/auth/me";
    if (!accountDeleted && !ACCESS_CHANGES.some((r) => r.test(url))) return;
    if (req.method === "PATCH" && url.startsWith("/api/pages/")) return; // title/icon edits
    collab.revalidateAll();
  });
  // Deletions take the files of what they deleted: from the data folder before answering (quick), from a bucket in
  // the background (it has to be listed).
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.method !== "DELETE" || reply.statusCode >= 400) return payload;
    const url = requestPath(req.url);
    if (url !== "/api/auth/me" && !ACCESS_CHANGES.some((r) => r.test(url))) return payload;
    const cleaning = cleanOrphanFiles(opts.db, opts.config.dataDir).catch((err) => req.log.warn({ err }, "Couldn't remove the files of deleted pages"));
    if (fileStore(opts.config.dataDir).kind === "folder") await cleaning;
    return payload;
  });

  // `desktop`: the desktop app's own Nootion, which can keep spaces in sync with a server (routes/desktop.ts).
  app.get("/api/health", async () => ({ ok: true, version: currentVersion(), ...(app.config.desktop ? { desktop: true } : {}) }));
  await app.register(setupRoutes, { prefix: "/api" });
  await app.register(desktopRoutes, { prefix: "/api/desktop" });
  await app.register(syncRoutes, { prefix: "/api/sync" });
  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(twoFactorRoutes, { prefix: "/api/auth" });
  await app.register(passkeyRoutes, { prefix: "/api/auth" });
  await app.register(adminRoutes, { prefix: "/api/admin" });
  await app.register(groupAdminRoutes, { prefix: "/api/admin/groups" });
  await app.register(groupRoutes, { prefix: "/api/groups" });
  await app.register(auditRoutes, { prefix: "/api/admin/audit" });
  await app.register(invitationRoutes, { prefix: "/api/invitations" });
  await app.register(workspaceRoutes, { prefix: "/api/workspaces" });
  await app.register(pageRoutes, { prefix: "/api/pages" });
  await app.register(libraryRoutes, { prefix: "/api/pages" });
  await app.register(commentRoutes, { prefix: "/api" });
  await app.register(syncedBlockRoutes, { prefix: "/api" });
  await app.register(blockRoutes, { prefix: "/api" });
  await app.register(automationRoutes, { prefix: "/api" });
  await app.register(recurrenceRoutes, { prefix: "/api/pages" });
  await app.register(backupRoutes, { prefix: "/api/admin/backups" });
  await app.register(mailRoutes, { prefix: "/api" });
  await app.register(passwordResetRoutes, { prefix: "/api/auth" });
  await app.register(ssoAdminRoutes, { prefix: "/api/admin/sso" });
  await app.register(ssoLoginRoutes, { prefix: "/api/auth/sso" });
  await app.register(scimRoutes, { prefix: SCIM_PATH });
  await app.register(updateRoutes, { prefix: "/api/admin/update" });
  await app.register(whatsNewRoutes, { prefix: "/api/whats-new" });
  await app.register(favoriteRoutes, { prefix: "/api/favorites" });
  await app.register(calendarFeedRoutes, { prefix: "/api/calendar-feeds" });
  await app.register(icalRoutes, { prefix: "/api/ical" });
  await app.register(homeRoutes, { prefix: "/api" });
  await app.register(inboxRoutes, { prefix: "/api" });
  await app.register(journalRoutes, { prefix: "/api" });
  await app.register(taskRoutes, { prefix: "/api" });
  await app.register(liveEventRoutes, { prefix: "/api" });
  await app.register(iconRoutes, { prefix: "/api/icons" });
  await app.register(reminderRoutes, { prefix: "/api/reminders" });
  await app.register(apiTokenRoutes, { prefix: "/api/tokens" });
  await app.register(buttonRoutes, { prefix: "/api/buttons" });
  await app.register(publicFormRoutes, { prefix: "/api/forms" });
  await app.register(databaseFormRoutes, { prefix: "/api" });
  await app.register(publicDatabaseFormRoutes, { prefix: "/api/database-forms" });
  await app.register(settingsRoutes, { prefix: "/api" });
  await app.register(brandingRoutes, { prefix: "/api" });
  await app.register(fontRoutes, { prefix: "/api" });
  await app.register(themeRoutes, { prefix: "/api" });
  await app.register(galleryRoutes, { prefix: "/api" });
  await app.register(oauthRoutes, { prefix: "/api/oauth" });
  await app.register(oauthDiscoveryRoutes);
  await app.register(mcpRoutes);
  await app.register(userRoutes, { prefix: "/api/users" });
  await app.register(publicRoutes, { prefix: "/api/public" });
  await app.register(attachmentRoutes, { prefix: "/api" });
  await app.register(pdfRoutes, { prefix: "/api" });
  await app.register(coverRoutes, { prefix: "/api" });
  await app.register(databaseRoutes, { prefix: "/api/databases" });
  await app.register(exportRoutes, { prefix: "/api" });
  await app.register(searchRoutes, { prefix: "/api/search" });
  await app.register(notionRoutes, { prefix: "/api/import/notion" });
  await app.register(fileImportRoutes, { prefix: "/api/import/files" });
  const pluginManager = new PluginManager(opts.db, {
    dirs: [
      { path: builtinPluginsDir(), builtin: true },
      { path: path.join(opts.config.dataDir, "plugins"), builtin: false },
    ],
    dataDir: opts.config.dataDir,
    appSecret: opts.config.appSecret,
    log: app.log,
    maxUploadMb: opts.config.maxUploadMb,
    appUrl: opts.config.appUrl,
    onAttachment: () => extractor.wake(),
    allowInstall: opts.config.pluginInstall !== false,
    inject: async (userId, method, apiPath, body) => {
      const res = await app.inject({
        method,
        url: `/api${apiPath}`,
        headers: { [ACT_AS_HEADER]: userId, [INTERNAL_HEADER]: INTERNAL_SECRET, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
      });
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
    },
  });
  app.decorate("plugins", pluginManager);
  app.addHook("onClose", () => pluginManager.stop());

  await app.register(pluginRoutes, { prefix: "/api/plugins" });
  await app.register(pluginAdminRoutes, { prefix: "/api/admin/plugins" });
  await registerCollabRoute(app, collab);
  await pluginManager.start();

  const webDir = opts.config.webDir;
  if (webDir && fs.existsSync(path.join(webDir, "index.html"))) {
    // The page and the manifest carry the instance's name and logo: they are made below, not served as they are.
    await app.register(fastifyStatic, {
      root: webDir,
      wildcard: false,
      index: false,
      globIgnore: ["index.html", "manifest.webmanifest"],
      cacheControl: false,
      setHeaders: (res, file) => {
        // Built files carry a hash in their name: browsers may keep them for good.
        // The rest (the page, the service worker, icons) is checked on every visit, so a new version reaches installed apps at once.
        res.header("cache-control", file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    const indexFile = path.join(webDir, "index.html");
    const manifestFile = path.join(webDir, "manifest.webmanifest");
    app.get("/manifest.webmanifest", async (_req, reply) => {
      if (!fs.existsSync(manifestFile)) throw notFound();
      const { logo } = getInstanceSettings(app.db);
      const manifest = brandManifest(JSON.parse(fs.readFileSync(manifestFile, "utf8")), getBranding(app.db), logoType(logo));
      return reply.header("content-type", "application/manifest+json").header("cache-control", "no-cache").send(JSON.stringify(manifest));
    });
    // Single-page app: unknown non-API GET routes serve index.html, with the instance's name and logo in it.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/")) {
        let html = brandIndexHtml(fs.readFileSync(indexFile, "utf8"), getBranding(app.db), logoType(getInstanceSettings(app.db).logo));
        // A mini-site on its own domain, or a public link: its title and the tags of shared-link previews.
        const path = req.url.split("?")[0]!;
        const domainSite = siteForHost(app.db, req.host);
        const publicMatch = domainSite ? null : /^\/p\/([A-Za-z0-9_-]+)(?:\/([0-9a-f-]{36}))?\/?$/.exec(path);
        const link = domainSite ?? (publicMatch ? (app.db.select().from(publicLinks).where(eq(publicLinks.token, publicMatch[1]!)).get() ?? null) : null);
        if (link) {
          const pageId = domainSite ? (/^\/([0-9a-f-]{36})\/?$/.exec(path)?.[1] ?? null) : (publicMatch?.[2] ?? null);
          const origin = domainSite ? domainUrl(opts.config.appUrl, domainSite.siteDomain!) : opts.config.appUrl;
          html = sitePageHtml(html, previewTags(app.db, link, origin, pageId), domainSite ? { token: domainSite.token } : null);
        }
        return reply.header("content-type", "text/html; charset=utf-8").header("cache-control", "no-cache").send(html);
      }
      return reply.status(404).send({ error: "not_found", message: withLocale(requestLocale(req), () => t("error.notFound")) });
    });
  } else {
    app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: "not_found", message: withLocale(requestLocale(req), () => t("error.notFound")) }));
  }

  return app;
}
