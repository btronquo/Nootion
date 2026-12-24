import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  BUILTIN_TEMPLATES,
  currentLocale,
  parseTemplateFile,
  publishTemplateInput,
  SERVER_TEMPLATES_MAX,
  t,
  TEMPLATE_FILE_MAX_BYTES,
  templateFileSchema,
  updateServerTemplateInput,
  useGalleryTemplateInput,
  type GalleryTemplate,
  type Locale,
  type TemplateFile,
} from "@nootion/shared";
import { pages, serverTemplates } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, requirePageRole, requireWorkspaceRole } from "../permissions.js";
import { nextPosition, pageMeta, sortPages, toSummary } from "../pages.js";
import { getInstanceSettings } from "../settings.js";
import { copyTree } from "../templates.js";
import { builtinCategory, builtinTemplate, isBuiltinTemplate } from "../gallery-builtins.js";
import { templateContents, templateToFile, useTemplateFile } from "../gallery.js";
import { assertUnlocked } from "../locks.js";
import { audit, settingsTarget } from "../audit.js";

/** The cards of the ready-made templates, by language (their contents don't change from one use to the next). */
const builtinCards = new Map<Locale, GalleryTemplate[]>();
function builtinList(locale: Locale): GalleryTemplate[] {
  let list = builtinCards.get(locale);
  if (!list) {
    list = BUILTIN_TEMPLATES.map((key) => {
      const file = builtinTemplate(key, locale);
      return {
        id: `builtin:${key}`,
        source: "builtin" as const,
        name: file.name,
        description: file.description,
        icon: file.icon,
        category: builtinCategory(key),
        contents: templateContents(file),
      };
    });
    builtinCards.set(locale, list);
  }
  return list;
}

/** Reads the template file sent as the "file" field of a form, and the other fields. */
async function readUpload(req: FastifyRequest): Promise<{ file: TemplateFile; fields: Record<string, string> }> {
  const part = await req.file();
  if (!part) throw new HttpError(400, "no_file", t("error.noFile"));
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of part.file) {
    size += chunk.length;
    if (size > TEMPLATE_FILE_MAX_BYTES) throw new HttpError(413, "template_too_large", t("gallery.tooLarge"));
    chunks.push(chunk);
  }
  const fields: Record<string, string> = {};
  for (const [name, field] of Object.entries(part.fields)) {
    if (field && !Array.isArray(field) && field.type === "field") fields[name] = String(field.value);
  }
  const file = parseTemplateFile(Buffer.concat(chunks).toString("utf8"));
  if (!file) throw new HttpError(400, "bad_template_file", t("gallery.notATemplateFile"));
  return { file, fields };
}

/**
 * The template gallery: the ready-made templates, those administrators share with the whole server, and the
 * template pages of the spaces; using one in an empty page or as a new page; template files to carry a template
 * elsewhere.
 */
export const galleryRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  const dataDir = app.config.dataDir;

  const settings = () => getInstanceSettings(db);
  const requireGallery = () => {
    if (!settings().templateGallery) throw new HttpError(403, "gallery_off", t("gallery.off"));
  };

  // Template pages of the spaces, as the user can read them.
  const spaceTemplates = (userId: string) =>
    sortPages(
      db
        .select(pageMeta)
        .from(pages)
        .where(and(eq(pages.template, true), eq(pages.kind, "page"), isNull(pages.deletedAt)))
        .all()
        .filter((p) => getPageRole(db, userId, p.id)),
    );

  /** The template behind a gallery id, as a file (ready-made or server ones); null for a template page. */
  const fileOf = (id: string): TemplateFile | null => {
    if (id.startsWith("builtin:")) {
      const key = id.slice(8);
      if (!isBuiltinTemplate(key) || !settings().builtinTemplates) throw notFound();
      return builtinTemplate(key, currentLocale());
    }
    const row = db.select().from(serverTemplates).where(eq(serverTemplates.id, id)).get();
    if (!row) return null;
    const parsed = templateFileSchema.safeParse(row.data);
    if (!parsed.success) throw new HttpError(500, "bad_template_file", t("gallery.notATemplateFile"));
    return { ...parsed.data, name: row.name, description: row.description, icon: row.icon };
  };

  const serverCard = (row: typeof serverTemplates.$inferSelect, userId: string): GalleryTemplate => ({
    id: row.id,
    source: "server",
    name: row.name,
    description: row.description,
    icon: row.icon,
    category: null,
    contents: row.contents as GalleryTemplate["contents"],
    // The page it came from, for those who can open it.
    sourcePageId: row.sourcePageId && getPageRole(db, userId, row.sourcePageId) ? row.sourcePageId : null,
    updatedAt: row.updatedAt.getTime(),
  });

  app.get("/gallery", async (req) => {
    const user = requireUser(req);
    const s = settings();
    const spaces: GalleryTemplate[] = spaceTemplates(user.id).map((p) => ({
      id: p.id,
      source: "space",
      name: p.title,
      description: "",
      icon: p.icon,
      category: null,
      contents: [],
    }));
    if (!s.templateGallery) return { enabled: false, templates: spaces };
    const server = db
      .select()
      .from(serverTemplates)
      .orderBy(desc(serverTemplates.updatedAt))
      .all()
      .map((row) => serverCard(row, user.id));
    return { enabled: true, templates: [...(s.builtinTemplates ? builtinList(currentLocale()) : []), ...server, ...spaces] };
  });

  // Uses a template: fills an empty page with it, or makes a new page at the top of a space.
  app.post("/gallery/use", async (req) => {
    const user = requireUser(req);
    const input = parseBody(useGalleryTemplateInput, req.body);
    let target: { workspaceId: string; parentId: string | null; position: number };
    let into: { pageId: string; title: string; icon: string | null; cover: string | null } | undefined;
    if (input.pageId) {
      const { page, chain } = requirePageRole(db, user.id, input.pageId, "editor");
      if (page.kind !== "page" || page.template) throw new HttpError(400, "bad_template", t("error.badTemplate"));
      if (chain.some((c) => c.id === input.id)) throw new HttpError(400, "bad_template", t("error.badTemplate"));
      assertUnlocked(page);
      target = { workspaceId: page.workspaceId, parentId: page.id, position: 0 };
      into = { pageId: page.id, title: page.title, icon: page.icon, cover: page.cover };
    } else {
      requireWorkspaceRole(db, user.id, input.workspaceId!, CAN_CREATE_ROOT_PAGES);
      target = { workspaceId: input.workspaceId!, parentId: null, position: nextPosition(db, input.workspaceId!, null) };
    }

    // A template page of a space: copied as "Start from a template" does.
    if (!input.id.startsWith("builtin:") && !db.select({ id: serverTemplates.id }).from(serverTemplates).where(eq(serverTemplates.id, input.id)).get()) {
      const { page: template } = requirePageRole(db, user.id, input.id, "viewer");
      if (!template.template || template.kind !== "page") throw new HttpError(400, "bad_template", t("error.badTemplate"));
      const id = await copyTree(db, app.collab, dataDir, template.id, { ...target, userId: user.id }, into);
      return { pageId: id };
    }
    requireGallery();
    const file = fileOf(input.id);
    if (!file) throw notFound();
    const id = await useTemplateFile(db, app.collab, dataDir, file, { ...target, userId: user.id }, into);
    return { pageId: id };
  });

  // A template as a file to download: a ready-made one, a server one, or a template page of a space.
  app.get<{ Params: { id: string } }>("/gallery/:id/file", async (req, reply) => {
    const user = requireUser(req);
    let file =
      req.params.id.startsWith("builtin:") || db.select({ id: serverTemplates.id }).from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get()
        ? (requireGallery(), fileOf(req.params.id))
        : null;
    if (!file) {
      const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
      if (page.kind !== "page") throw new HttpError(400, "not_a_page", t("error.notAPage"));
      file = await templateToFile(db, dataDir, user.id, page.id, { name: page.title });
      audit(db, req, { action: "export.page", target: { type: "page", id: page.id, label: page.title }, details: { format: "template" } });
    }
    return reply.header("Content-Type", "application/json; charset=utf-8").header("Cache-Control", "no-store").send(JSON.stringify(file));
  });

  // A template file, imported as a template page at the top of a space ("workspaceId" field).
  app.post("/gallery/import", async (req) => {
    const user = requireUser(req);
    const { file, fields } = await readUpload(req);
    const workspaceId = fields.workspaceId ?? "";
    requireWorkspaceRole(db, user.id, workspaceId, CAN_CREATE_ROOT_PAGES);
    const id = await useTemplateFile(db, app.collab, dataDir, file, {
      workspaceId,
      parentId: null,
      position: nextPosition(db, workspaceId, null),
      userId: user.id,
      template: true,
    });
    // The page is named after the template, whatever its own title was.
    db.update(pages).set({ title: file.name }).where(eq(pages.id, id)).run();
    const page = db.select(pageMeta).from(pages).where(eq(pages.id, id)).get()!;
    return { page: toSummary(page) };
  });

  /* ---------- Templates of the whole server, for administrators ---------- */

  const countServer = () => db.select({ id: serverTemplates.id }).from(serverTemplates).all().length;
  const logChange = (req: FastifyRequest, details: Record<string, unknown>) =>
    audit(db, req, { action: "settings.changed", target: settingsTarget("templates"), details: { keys: ["serverTemplates"], ...details } });

  app.get("/admin/gallery", async (req) => {
    const user = requireAdmin(req);
    return {
      templates: db
        .select()
        .from(serverTemplates)
        .orderBy(desc(serverTemplates.updatedAt))
        .all()
        .map((row) => serverCard(row, user.id)),
    };
  });

  // Shares a template page with every space: a copy, updated when shared again.
  app.post("/admin/gallery/publish", async (req) => {
    const user = requireAdmin(req);
    const input = parseBody(publishTemplateInput, req.body);
    const { page } = requirePageRole(db, user.id, input.pageId, "viewer");
    if (page.kind !== "page" || !page.template) throw new HttpError(400, "bad_template", t("error.badTemplate"));
    const existing = db.select().from(serverTemplates).where(eq(serverTemplates.sourcePageId, page.id)).get();
    if (!existing && countServer() >= SERVER_TEMPLATES_MAX) throw new HttpError(400, "too_many_templates", t("gallery.tooMany", { max: SERVER_TEMPLATES_MAX }));
    const name = page.title.trim() || t("template.untitled");
    const description = input.description ?? existing?.description ?? "";
    const file = await templateToFile(db, dataDir, user.id, page.id, { name, description }, { shared: true });
    const values = { name: file.name, description, icon: page.icon, data: file, contents: templateContents(file), updatedAt: new Date() };
    let id: string;
    if (existing) {
      id = existing.id;
      db.update(serverTemplates).set(values).where(eq(serverTemplates.id, id)).run();
    } else {
      id = randomUUID();
      db.insert(serverTemplates)
        .values({ id, ...values, sourcePageId: page.id, createdBy: user.id })
        .run();
    }
    logChange(req, { [existing ? "updated" : "added"]: name });
    return { template: serverCard(db.select().from(serverTemplates).where(eq(serverTemplates.id, id)).get()!, user.id) };
  });

  // Whether a template page is shared with the whole server, for its banner.
  app.get<{ Params: { pageId: string } }>("/gallery/shared/:pageId", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.pageId, "viewer");
    const row = db.select().from(serverTemplates).where(eq(serverTemplates.sourcePageId, req.params.pageId)).get();
    return { template: row ? serverCard(row, user.id) : null };
  });

  // A template file, added to the server's templates.
  app.post("/admin/gallery/import", async (req) => {
    const user = requireAdmin(req);
    if (countServer() >= SERVER_TEMPLATES_MAX) throw new HttpError(400, "too_many_templates", t("gallery.tooMany", { max: SERVER_TEMPLATES_MAX }));
    const { file } = await readUpload(req);
    const id = randomUUID();
    db.insert(serverTemplates)
      .values({
        id,
        name: file.name,
        description: file.description,
        icon: file.icon,
        data: file,
        contents: templateContents(file),
        sourcePageId: null,
        createdBy: user.id,
      })
      .run();
    logChange(req, { added: file.name });
    return { template: serverCard(db.select().from(serverTemplates).where(eq(serverTemplates.id, id)).get()!, user.id) };
  });

  app.patch<{ Params: { id: string } }>("/admin/gallery/:id", async (req) => {
    const user = requireAdmin(req);
    const input = parseBody(updateServerTemplateInput, req.body);
    const row = db.select().from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get();
    if (!row) throw notFound();
    db.update(serverTemplates)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(serverTemplates.id, row.id))
      .run();
    logChange(req, { updated: input.name ?? row.name });
    return { template: serverCard(db.select().from(serverTemplates).where(eq(serverTemplates.id, row.id)).get()!, user.id) };
  });

  // Pages already made from it stay as they are.
  app.delete<{ Params: { id: string } }>("/admin/gallery/:id", async (req) => {
    requireAdmin(req);
    const row = db.select().from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get();
    if (!row) throw notFound();
    db.delete(serverTemplates).where(eq(serverTemplates.id, row.id)).run();
    logChange(req, { removed: row.name });
    return { ok: true };
  });
};
