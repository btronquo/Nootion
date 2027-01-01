import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import * as Y from "yjs";
import {
  atLeast,
  PEOPLE_TYPES,
  t,
  TEMPLATE_FILE_FORMAT,
  TEMPLATE_FILE_MAX_BYTES,
  TEMPLATE_FILE_VERSION,
  type GalleryTemplate,
  type PropertyType,
  type TemplateFile,
} from "@nootion/shared";
import type { Db } from "./db/index.js";
import { attachments, databaseProperties, databaseViews, pages } from "./db/schema.js";
import { fileStore, holdFiles } from "./files.js";
import { encodeContent, setProsemirrorJSON, writeContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { listDescendants } from "./pages.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";
import { renewBlockIds } from "./templates.js";
import { blockIdsIn } from "./block-links.js";
import { getChain, getPageRole, pageEditorIds } from "./permissions.js";
import { HttpError } from "./http.js";

/*
 * Template files (.nootion-template.json): a page with its subpages, databases (columns, views, rows) and files,
 * in a form that doesn't depend on the server it comes from. Every id in it is a UUID, replaced by a new one when the
 * template is used, wherever it appears (links between its pages, cells, views, file links), as copyTree does.
 * The ready-made templates (gallery-builtins.ts) and the server's templates (server_templates) are kept in this form.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Makes a template file from a page and everything under it, as `userId` sees it. What would not mean anything on
 * another server is left out: people in cells, relations to databases outside the page, the server's own fonts.
 */
export async function templateToFile(
  db: Db,
  dataDir: string,
  userId: string,
  rootId: string,
  meta: { name: string; description?: string },
  /** Shared with the whole server: a synced block from outside the template goes only if all its editors can read it. */
  opts: { shared?: boolean } = {},
): Promise<TemplateFile> {
  const root = db.select().from(pages).where(eq(pages.id, rootId)).get();
  if (!root || root.kind !== "page") throw new Error("Not a page");
  const below = listDescendants(db, rootId).filter((p) => p.kind === "page" || p.kind === "database" || p.kind === "row");
  const sources = [
    root,
    ...(below.length
      ? db
          .select()
          .from(pages)
          .where(
            inArray(
              pages.id,
              below.map((p) => p.id),
            ),
          )
          .all()
      : []),
  ];
  const pageIds = new Set(sources.map((p) => p.id));
  // A page whose parent was left out (a synced block's page in between) goes too.
  const kept = sources.filter((p) => p.id === rootId || (p.parentId && pageIds.has(p.parentId)));
  const keptIds = new Set(kept.map((p) => p.id));
  const databases = kept.filter((p) => p.kind === "database").map((p) => p.id);

  let props = databases.length ? db.select().from(databaseProperties).where(inArray(databaseProperties.databaseId, databases)).all() : [];
  // Relations to databases outside the page go, and the rollups that follow them.
  const goneProps = new Set(
    props.filter((p) => p.type === "relation" && !keptIds.has(String((p.config as { databaseId?: string }).databaseId ?? ""))).map((p) => p.id),
  );
  for (const p of props)
    if (p.type === "rollup" && goneProps.has(String((p.config as { relationPropertyId?: string }).relationPropertyId ?? ""))) goneProps.add(p.id);
  props = props.filter((p) => !goneProps.has(p.id));
  const typeOf = new Map(props.map((p) => [p.id, p.type as PropertyType]));

  const views = db
    .select()
    .from(databaseViews)
    .where(inArray(databaseViews.databaseId, databases.length ? databases : ["-"]))
    .all()
    .concat(
      db
        .select()
        .from(databaseViews)
        .where(inArray(databaseViews.ownerPageId, [...keptIds]))
        .all(),
    )
    // Views of the database itself, or of a linked view showing a database of the page, in a page of the template.
    .filter((v, i, all) => all.findIndex((x) => x.id === v.id) === i)
    .filter((v) => keptIds.has(v.databaseId) && (!v.ownerPageId || keptIds.has(v.ownerPageId)) && !v.orphanedAt);

  const readable = canReadSynced(db, userId);
  const editors = new Map<string, string[]>();
  const canRead = (id: string, holder: string | null, pageId: string) => {
    if (!readable(id)) return false;
    if (!opts.shared || getChain(db, id).some((c) => c.id === rootId)) return true;
    const where = holder ?? pageId;
    if (!editors.has(where)) editors.set(where, pageEditorIds(db, where));
    return editors.get(where)!.every((u) => atLeast(getPageRole(db, u, id), "viewer"));
  };
  const cleanCells = (values: Record<string, unknown> | null) => {
    if (!values) return null;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      const type = typeOf.get(key);
      if (!type || PEOPLE_TYPES.includes(type)) continue;
      out[key] = type === "relation" && Array.isArray(value) ? value.filter((id) => typeof id === "string" && keptIds.has(id)) : value;
    }
    return out;
  };

  const fileRows = db
    .select()
    .from(attachments)
    .where(inArray(attachments.pageId, [...keptIds]))
    .all();
  const store = fileStore(dataDir);
  const files: TemplateFile["files"] = [];
  let total = 0;
  for (const f of fileRows) {
    const data = await store.read(f.id);
    if (!data) continue;
    total += data.length;
    if (total > (TEMPLATE_FILE_MAX_BYTES * 3) / 4) throw new HttpError(413, "template_too_large", t("gallery.tooLarge"));
    files.push({ id: f.id, pageId: f.pageId, filename: f.filename, mimeType: f.mimeType, data: data.toString("base64") });
  }

  const builtinFont = (font: string | null) => (font === "sans" || font === "serif" || font === "mono" ? font : null);
  return {
    format: TEMPLATE_FILE_FORMAT,
    version: TEMPLATE_FILE_VERSION,
    name: meta.name.trim().slice(0, 80) || t("template.untitled"),
    description: (meta.description ?? "").slice(0, 300),
    icon: root.icon,
    root: root.id,
    pages: kept.map((p) => ({
      id: p.id,
      parentId: p.id === rootId ? null : p.parentId,
      kind: p.kind as "page" | "database" | "row",
      title: p.title,
      icon: p.icon,
      description: p.description,
      fullWidth: p.fullWidth,
      font: builtinFont(p.font),
      cover: p.cover,
      coverPosition: p.coverPosition,
      coverCredit: p.coverCredit ?? null,
      position: p.position,
      props: p.kind === "row" ? cleanCells(p.props ?? null) : null,
      template: p.id === rootId ? false : p.template,
      defaultTemplateId: p.defaultTemplateId && keptIds.has(p.defaultTemplateId) ? p.defaultTemplateId : null,
      content: p.contentJson ? (inlineSyncedBlocks(db, p.contentJson as ProseMirrorNode, (id, holder) => canRead(id, holder, p.id)) as { type: "doc" }) : null,
    })),
    properties: props.map((p) => {
      const config = { ...(p.config as Record<string, unknown>) };
      if (typeof config.twinPropertyId === "string" && !typeOf.has(config.twinPropertyId)) config.twinPropertyId = null;
      return { id: p.id, databaseId: p.databaseId, name: p.name, type: p.type as PropertyType, config, position: p.position };
    }),
    views: views.map((v) => ({
      id: v.id,
      databaseId: v.databaseId,
      name: v.name,
      type: v.type as TemplateFile["views"][number]["type"],
      config: v.config,
      position: v.position,
      ownerPageId: v.ownerPageId,
      ownerBlockId: v.ownerBlockId,
    })),
    files,
  };
}

export interface UseTarget {
  workspaceId: string;
  parentId: string | null;
  position: number;
  userId: string;
  /** Whether the new page is itself a template (a template file imported into a space). */
  template?: boolean;
}

/**
 * Makes pages from a template file: a new page (returns its id), or, with `into`, fills that existing empty page
 * with the template's content and puts its subpages under it.
 */
export async function useTemplateFile(
  db: Db,
  collab: Collab,
  dataDir: string,
  file: TemplateFile,
  target: UseTarget,
  into?: { pageId: string; title: string; icon: string | null; cover: string | null },
): Promise<string> {
  const ids = new Map<string, string>();
  for (const x of [...file.pages, ...file.properties, ...file.views, ...file.files]) {
    if (!UUID.test(x.id)) throw new Error("Not a UUID");
    ids.set(x.id.toLowerCase(), randomUUID());
  }
  // Blocks get ids of their own, as in copyTree (the editor makes only UUIDs).
  for (const p of file.pages) for (const id of blockIdsIn(p.content as ProseMirrorNode | null)) if (UUID.test(id)) ids.set(id.toLowerCase(), randomUUID());
  if (into) ids.set(file.root.toLowerCase(), into.pageId);
  const pattern = new RegExp([...ids.keys()].join("|"), "gi");
  const remap = <T>(value: T): T =>
    value === null || value === undefined ? value : (JSON.parse(JSON.stringify(value).replace(pattern, (m) => ids.get(m.toLowerCase())!)) as T);
  const newId = (id: string) => ids.get(id.toLowerCase())!;

  const decoded = file.files.map((f) => ({ ...f, buffer: Buffer.from(f.data, "base64") }));
  const store = fileStore(dataDir);
  let rootContent: ProseMirrorNode | null = null;
  const root = file.pages.find((p) => p.id === file.root)!;

  const writeRows = () =>
    db.transaction((tx) => {
      for (const p of file.pages) {
        const id = newId(p.id);
        const isRoot = p.id === file.root;
        const content = p.content ? renewBlockIds(remap(p.content as ProseMirrorNode)) : null;
        if (isRoot && into) {
          rootContent = content;
          continue;
        }
        let encoded: ReturnType<typeof encodeContent> | null = null;
        if (content) {
          const doc = new Y.Doc();
          setProsemirrorJSON(doc, content);
          encoded = encodeContent(doc);
        }
        tx.insert(pages)
          .values({
            id,
            workspaceId: target.workspaceId,
            parentId: isRoot ? target.parentId : newId(p.parentId!),
            kind: p.kind,
            title: p.title,
            icon: p.icon,
            description: p.description,
            fullWidth: p.fullWidth,
            font: p.font,
            cover: remap(p.cover),
            coverPosition: p.coverPosition,
            coverCredit: p.coverCredit,
            position: isRoot ? target.position : p.position,
            createdBy: target.userId,
            contentState: encoded?.state ?? null,
            contentJson: encoded?.json ?? null,
            contentText: encoded?.text ?? null,
            props: remap(p.props),
            template: isRoot ? (target.template ?? false) : p.template,
            defaultTemplateId: p.defaultTemplateId ? (ids.get(p.defaultTemplateId.toLowerCase()) ?? null) : null,
          })
          .run();
      }
      for (const prop of file.properties) {
        tx.insert(databaseProperties)
          .values({
            id: newId(prop.id),
            databaseId: newId(prop.databaseId),
            name: prop.name,
            type: prop.type,
            config: remap(prop.config),
            position: prop.position,
          })
          .run();
      }
      for (const v of file.views) {
        tx.insert(databaseViews)
          .values({
            id: newId(v.id),
            databaseId: newId(v.databaseId),
            name: v.name,
            type: v.type,
            config: remap(v.config),
            position: v.position,
            ownerPageId: v.ownerPageId ? newId(v.ownerPageId) : null,
            ownerBlockId: v.ownerBlockId,
          })
          .run();
      }
      for (const f of decoded) {
        tx.insert(attachments)
          .values({ id: newId(f.id), pageId: newId(f.pageId), filename: f.filename, mimeType: f.mimeType, size: f.buffer.length, createdBy: target.userId })
          .run();
      }
      if (into) {
        tx.update(pages)
          .set({
            title: into.title || root.title,
            icon: into.icon ?? root.icon,
            cover: into.cover ?? remap(root.cover),
            coverPosition: into.cover ? undefined : root.coverPosition,
            coverCredit: into.cover ? undefined : root.coverCredit,
            fullWidth: root.fullWidth,
            font: root.font,
            updatedAt: new Date(),
          })
          .where(eq(pages.id, into.pageId))
          .run();
      }
    });

  // Files are written first (outside the transaction, which can't wait), and kept from the orphan cleaner until
  // their rows are in.
  await holdFiles(
    decoded.map((f) => newId(f.id)),
    async () => {
      for (const f of decoded) await store.putBuffer(newId(f.id), f.buffer, f.mimeType);
      writeRows();
    },
  );
  // The page being filled may be open in an editor: its content goes through the live document.
  if (into && rootContent) await writeContent(collab, db, into.pageId, rootContent);
  return newId(file.root);
}

/** What a template holds at its first level, for the gallery's cards. */
export function templateContents(file: TemplateFile): GalleryTemplate["contents"] {
  const rows = new Map<string, number>();
  for (const p of file.pages) if (p.kind === "row" && !p.template && p.parentId) rows.set(p.parentId, (rows.get(p.parentId) ?? 0) + 1);
  return file.pages
    .filter((p) => p.parentId === file.root && (p.kind === "page" || p.kind === "database"))
    .sort((a, b) => a.position - b.position)
    .map((p) => ({
      kind: p.kind as "page" | "database",
      title: p.title,
      icon: p.icon,
      ...(p.kind === "database" ? { rows: rows.get(p.id) ?? 0 } : {}),
    }));
}
