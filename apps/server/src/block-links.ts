import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { atLeast } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { blockRenames, contentChores, databaseViews, pages } from "./db/schema.js";
import { CONTENT_FIELD, editContent, readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { getPageRole } from "./permissions.js";

/**
 * Links to blocks ("/page/<page>#block-<id>") name the page the block was in when the link was made. A block keeps its
 * id when it moves to another page, so a link that no longer finds it there looks for it elsewhere: the block has one
 * id, in one page. Copies get ids of their own (templates, duplicated pages, content sent by the API); copies made
 * before that are given theirs once (see renewCopiedBlockIds).
 */

/** The ids of the blocks in a page's content (the `blockId` a link to a block points at). */
export function blockIdsIn(node: ProseMirrorNode | null | undefined, out = new Set<string>()): Set<string> {
  if (!node) return out;
  const id = node.attrs?.blockId;
  if (typeof id === "string" && id) out.add(id);
  for (const c of node.content ?? []) blockIdsIn(c, out);
  return out;
}

export const holdsBlock = (node: ProseMirrorNode | null | undefined, id: string) => blockIdsIn(node).has(id);

/** Ids are written as they are in the stored JSON: only these can be looked for as text. */
const SAFE_ID = /^[\w-]{1,100}$/;

/**
 * Pages whose content holds one of the blocks, other than `except`: their stored content (a quick text search, then
 * checked), and the pages open in live editing, whose stored copy may be a few seconds old.
 */
function pagesHolding(db: Db, collab: Collab, ids: string[], except?: string): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const wanted = ids.filter((id) => SAFE_ID.test(id));
  if (!wanted.length) return found;
  const check = (pageId: string, content: ProseMirrorNode | null) => {
    if (pageId === except || !content) return;
    const held = blockIdsIn(content);
    const hits = wanted.filter((id) => held.has(id));
    if (hits.length) found.set(pageId, new Set(hits));
    else found.delete(pageId);
  };
  // In batches: a long list of ids would make a long query.
  for (let i = 0; i < wanted.length; i += 50) {
    const batch = wanted.slice(i, i + 50);
    const rows = db
      .select({ id: pages.id, content: pages.contentJson })
      .from(pages)
      .where(
        sql`(${sql.join(
          batch.map((id) => sql`instr(${pages.contentJson}, ${`"blockId":"${id}"`}) > 0`),
          sql` OR `,
        )})`,
      )
      .all();
    for (const r of rows) check(r.id, r.content as ProseMirrorNode | null);
  }
  for (const pageId of collab.documents.keys()) check(pageId, readContent(collab, db, pageId));
  return found;
}

export interface BlockPlace {
  pageId: string;
  blockId: string;
}

/**
 * Where a block is now, for someone following a link to it that named `hint`: that page if it still holds it, else
 * the page (readable by the user, out of the trash) it moved to. A block in a synced block is in the page the synced
 * block was made in. Null when the user can't read it anywhere: they aren't told whether it exists.
 */
export function locateBlock(db: Db, collab: Collab, userId: string, blockId: string, hint?: string | null): BlockPlace | null {
  if (!SAFE_ID.test(blockId)) return null;
  let id = blockId;
  if (hint) {
    // A copy whose block got an id of its own: the link made to the copy leads to it.
    const renamed = db
      .select({ newId: blockRenames.newId })
      .from(blockRenames)
      .where(and(eq(blockRenames.pageId, hint), eq(blockRenames.oldId, blockId)))
      .get();
    if (renamed) id = renamed.newId;
    if (atLeast(getPageRole(db, userId, hint), "viewer") && holdsBlock(readContent(collab, db, hint), id)) return { pageId: hint, blockId: id };
  }
  const places: { pageId: string; template: boolean; updatedAt: number }[] = [];
  for (const pageId of pagesHolding(db, collab, [id]).keys()) {
    const row = db
      .select({ id: pages.id, kind: pages.kind, parentId: pages.parentId, template: pages.template, updatedAt: pages.updatedAt })
      .from(pages)
      .where(eq(pages.id, pageId))
      .get();
    // Out of the trash (with the pages above it), and readable, as the page that shows it.
    if (!row || !atLeast(getPageRole(db, userId, row.id), "viewer")) continue;
    const shown = row.kind === "block" && row.parentId ? row.parentId : row.id;
    if (shown !== row.id && !atLeast(getPageRole(db, userId, shown), "viewer")) continue;
    places.push({ pageId: shown, template: row.template, updatedAt: row.updatedAt?.getTime() ?? 0 });
  }
  // Should copies remain somewhere (restored from the history), the block rather than a template, the latest edited.
  places.sort((a, b) => Number(a.template) - Number(b.template) || b.updatedAt - a.updatedAt);
  return places[0] ? { pageId: places[0].pageId, blockId: id } : null;
}

/** The content without the blocks' ids for ids held by `except`: blocks sent there are copies, not the blocks. */
function withoutIds(node: ProseMirrorNode, ids: Set<string>): ProseMirrorNode {
  const id = node.attrs?.blockId;
  const attrs = typeof id === "string" && ids.has(id) ? { ...node.attrs, blockId: null } : node.attrs;
  return { ...node, ...(attrs ? { attrs } : {}), ...(node.content ? { content: node.content.map((c) => withoutIds(c, ids)) } : {}) };
}

/**
 * Content sent to a page through the API: blocks whose id another page already has are copies, and lose it (the
 * editor gives them one when a link is made). Blocks moved from `movedFrom` keep theirs: they leave it.
 */
export function dropCopiedBlockIds(db: Db, collab: Collab, node: ProseMirrorNode, pageId: string, movedFrom?: string | null): ProseMirrorNode {
  const ids = [...blockIdsIn(node)];
  if (!ids.length) return node;
  const copied = new Set<string>();
  for (const [holder, held] of pagesHolding(db, collab, ids, pageId)) if (holder !== movedFrom) for (const id of held) copied.add(id);
  return copied.size ? withoutIds(node, copied) : node;
}

/** The ids of the linked database views in the blocks (their views belong to them, by this id, in their page). */
function linkIdsIn(nodes: ProseMirrorNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.type === "databaseBlock" && n.attrs?.linked && typeof n.attrs.linkId === "string") out.push(n.attrs.linkId);
    linkIdsIn(n.content ?? [], out);
  }
  return out;
}

/** Blocks moved from a page to another: the views of linked databases among them go with them. */
export function moveBlockViews(db: Db, nodes: ProseMirrorNode[], from: string, to: string) {
  const linkIds = linkIdsIn(nodes);
  if (!linkIds.length) return;
  db.update(databaseViews)
    .set({ ownerPageId: to })
    .where(and(eq(databaseViews.ownerPageId, from), inArray(databaseViews.ownerBlockId, linkIds)))
    .run();
}

/** Sets new ids on the blocks of a Yjs document (`renames`: old id → new id; each id is renamed once). */
function renameInY(doc: Y.Doc, renames: Map<string, string>) {
  const walk = (el: Y.XmlFragment | Y.XmlElement) => {
    for (const child of el.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      const id = child.getAttribute("blockId");
      if (typeof id === "string" && renames.has(id)) child.setAttribute("blockId", renames.get(id)!);
      walk(child);
    }
  };
  doc.transact(() => walk(doc.getXmlFragment(CONTENT_FIELD)));
}

function renameInJson(node: ProseMirrorNode, renames: Map<string, string>): ProseMirrorNode {
  const id = node.attrs?.blockId;
  const attrs = typeof id === "string" && renames.has(id) ? { ...node.attrs, blockId: renames.get(id)! } : node.attrs;
  return { ...node, ...(attrs ? { attrs } : {}), ...(node.content ? { content: node.content.map((c) => renameInJson(c, renames)) } : {}) };
}

/**
 * Copies made before they got ids of their own (pages made from templates, duplicated pages) have the ids of the
 * original's blocks: a link to one of them could lead to the other. The oldest page keeps the id; the others get a new
 * one, and links to the old id that name them still lead to their block (block_renames). Done once, at start.
 */
export async function renewCopiedBlockIds(db: Db, collab: Collab): Promise<number> {
  const chore = db.select().from(contentChores).where(eq(contentChores.name, "block-ids")).get();
  if (!chore) return 0;
  const rows = db
    .select({ id: pages.id, content: pages.contentJson, hasState: sql<number>`${pages.contentState} IS NOT NULL` })
    .from(pages)
    .where(sql`instr(${pages.contentJson}, '"blockId":"') > 0`)
    .orderBy(pages.createdAt, pages.id)
    .all();
  const owner = new Map<string, string>();
  let renamed = 0;
  for (const r of rows) {
    const renames = new Map<string, string>();
    for (const id of blockIdsIn(r.content as ProseMirrorNode | null)) {
      if (!owner.has(id)) owner.set(id, r.id);
      else if (owner.get(id) !== r.id) renames.set(id, randomUUID());
    }
    if (!renames.size) continue;
    if (r.hasState || collab.documents.has(r.id)) await editContent(collab, db, r.id, (doc) => renameInY(doc, renames));
    // Content written without its Yjs state (older imports): the JSON is all there is.
    else
      db.update(pages)
        .set({ contentJson: renameInJson(r.content as ProseMirrorNode, renames) })
        .where(eq(pages.id, r.id))
        .run();
    for (const [oldId, newId] of renames) db.insert(blockRenames).values({ pageId: r.id, oldId, newId }).onConflictDoNothing().run();
    renamed += renames.size;
  }
  db.delete(contentChores).where(eq(contentChores.name, "block-ids")).run();
  return renamed;
}
