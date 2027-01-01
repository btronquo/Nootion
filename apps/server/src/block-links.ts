import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { atLeast, type BlockPreview, type BlockReferences } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { blockRenames, commentThreads, contentChores, databaseViews, pages } from "./db/schema.js";
import { CONTENT_FIELD, editContent, prosemirrorToText, readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { toSummary } from "./pages.js";
import { getPageRole } from "./permissions.js";

/**
 * Links to blocks ("/page/<page>#block-<id>") name the page the block was in when the link was made. A block keeps its
 * id when it moves to another page, so a link that no longer finds it there looks for it elsewhere: the block has one
 * id, in one page. Copies get ids of their own (templates, duplicated pages, content sent by the API); copies made
 * before that are given theirs once (see renewCopiedBlockIds).
 */

/**
 * The node of references to a block, inline in text: `{ target, pageId }`, the block's id and the page it was in then
 * (not `blockId`, which is a block's own id).
 */
export const BLOCK_REFERENCE = "blockMention";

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
  /** The page whose content holds it: `pageId`, or the hidden page of the synced block it is in. */
  holderId: string;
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
    if (atLeast(getPageRole(db, userId, hint), "viewer") && holdsBlock(readContent(collab, db, hint), id)) return { pageId: hint, blockId: id, holderId: hint };
  }
  const places: { pageId: string; holderId: string; template: boolean; updatedAt: number }[] = [];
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
    places.push({ pageId: shown, holderId: row.id, template: row.template, updatedAt: row.updatedAt?.getTime() ?? 0 });
  }
  // Should copies remain somewhere (restored from the history), the block rather than a template, the latest edited.
  places.sort((a, b) => Number(a.template) - Number(b.template) || b.updatedAt - a.updatedAt);
  return places[0] ? { pageId: places[0].pageId, blockId: id, holderId: places[0].holderId } : null;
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

const PREVIEW = 120;
const EXCERPT = 160;
const short = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

function findBlock(node: ProseMirrorNode, id: string): ProseMirrorNode | null {
  if (node.attrs?.blockId === id) return node;
  for (const c of node.content ?? []) {
    const found = findBlock(c, id);
    if (found) return found;
  }
  return null;
}

/**
 * What a reference to a block shows: the block's text as it is now, and the page it is in. Null when the user can't
 * read it (or it is gone): the reference says "Block not found", and nothing else.
 */
export function blockPreview(db: Db, collab: Collab, userId: string, blockId: string, hint?: string | null): BlockPreview | null {
  const place = locateBlock(db, collab, userId, blockId, hint);
  if (!place) return null;
  const node = findBlock(readContent(collab, db, place.holderId), place.blockId);
  const page = db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, place.pageId)).get();
  if (!node || !page) return null;
  return {
    pageId: place.pageId,
    blockId: place.blockId,
    pageTitle: page.title,
    pageIcon: page.icon,
    text: short(prosemirrorToText(node), PREVIEW),
    type: node.type,
  };
}

/** The ids of the blocks a node refers to: references, and text links to "…#block-<id>". */
function referredIn(node: ProseMirrorNode, out: Set<string>): Set<string> {
  if (node.type === BLOCK_REFERENCE && typeof node.attrs?.target === "string") out.add(node.attrs.target);
  for (const m of node.marks ?? []) {
    const id = m.type === "link" && typeof m.attrs?.href === "string" ? /#block-([\w-]+)$/.exec(m.attrs.href)?.[1] : undefined;
    if (id) out.add(id);
  }
  for (const c of node.content ?? []) referredIn(c, out);
  return out;
}

/** The text of the first block of text that refers to the block. */
function excerptOf(node: ProseMirrorNode, id: string): string | null {
  for (const child of node.content ?? []) {
    if (!referredIn(child, new Set()).has(id)) continue;
    const isText = (child.content ?? []).some((c) => c.type === "text" || c.type === BLOCK_REFERENCE);
    if (isText || !child.content?.length) return short(prosemirrorToText(child), EXCERPT);
    return excerptOf(child, id);
  }
  return null;
}

/**
 * The blocks of a page cited elsewhere (by a reference, or a link to the block), with the pages that cite them,
 * readable by the user, most recently edited first. A citation in a synced block counts for the page it lives in.
 */
export function blockReferences(db: Db, collab: Collab, userId: string, pageId: string): BlockReferences {
  const own = [...blockIdsIn(readContent(collab, db, pageId))].filter((id) => SAFE_ID.test(id));
  const out: BlockReferences = {};
  if (!own.length) return out;
  const wanted = new Set(own);
  const candidates = new Map<string, ProseMirrorNode | null>();
  for (let i = 0; i < own.length; i += 50) {
    const batch = own.slice(i, i + 50);
    const rows = db
      .select({ id: pages.id, content: pages.contentJson })
      .from(pages)
      .where(
        sql`(${sql.join(
          batch.map((id) => sql`instr(${pages.contentJson}, ${id}) > 0`),
          sql` OR `,
        )})`,
      )
      .all();
    for (const r of rows) candidates.set(r.id, r.content as ProseMirrorNode | null);
  }
  for (const id of collab.documents.keys()) candidates.set(id, null);
  const found: { page: typeof pages.$inferSelect; ids: string[]; content: ProseMirrorNode }[] = [];
  for (const id of candidates.keys()) {
    const content = collab.documents.has(id) ? readContent(collab, db, id) : candidates.get(id);
    if (!content) continue;
    const ids = [...referredIn(content, new Set())].filter((b) => wanted.has(b));
    if (!ids.length) continue;
    if (!atLeast(getPageRole(db, userId, id), "viewer")) continue;
    let page = db.select().from(pages).where(eq(pages.id, id)).get();
    if (page?.kind === "block" && page.parentId) page = db.select().from(pages).where(eq(pages.id, page.parentId)).get();
    if (!page || page.kind === "block" || !atLeast(getPageRole(db, userId, page.id), "viewer")) continue;
    found.push({ page, ids, content });
  }
  found.sort((a, b) => (b.page.updatedAt?.getTime() ?? 0) - (a.page.updatedAt?.getTime() ?? 0));
  for (const f of found) {
    for (const id of f.ids) {
      const list = (out[id] ??= []);
      if (list.some((p) => p.id === f.page.id)) continue;
      list.push({ ...toSummary(f.page), excerpt: excerptOf(f.content, id) ?? "" });
    }
  }
  return out;
}

/**
 * A point of a comment's passage in blocks being moved: in the block of text at `path` (indices from the blocks moved,
 * then down their children), before its `offset`-th character (inline), or before the `offset`-th child of the block
 * at `path` (a block commented as a whole, an image). The browser reads it from the page the blocks leave.
 */
export interface MovedPoint {
  path: number[];
  offset: number;
  inline: boolean;
}

export interface MovedThread {
  threadId: string;
  start: MovedPoint;
  end: MovedPoint;
}

/** The point as a Yjs relative position in the page the blocks went to (added at `index` of its content). */
function relativeAt(fragment: Y.XmlFragment, index: number, p: MovedPoint, assoc: number): Y.RelativePosition | null {
  if (!p.path.length) {
    if (p.inline || p.offset < 0) return null;
    return Y.createRelativePositionFromTypeIndex(fragment, index + p.offset, assoc);
  }
  let el: unknown = fragment.get(index + p.path[0]!);
  for (const i of p.path.slice(1)) el = el instanceof Y.XmlElement ? el.get(i) : null;
  if (!(el instanceof Y.XmlElement)) return null;
  const kids = el.toArray();
  if (!p.inline) return p.offset >= 0 && p.offset <= kids.length ? Y.createRelativePositionFromTypeIndex(el, p.offset, assoc) : null;
  // Text runs are one Yjs text each; an inline node (a link to a page, a date…) counts for one.
  let seen = 0;
  for (const k of kids) {
    const size = k instanceof Y.XmlText ? k.length : 1;
    if (k instanceof Y.XmlText) {
      const inside = assoc >= 0 ? p.offset >= seen && p.offset < seen + size : p.offset > seen && p.offset <= seen + size;
      if (inside) return Y.createRelativePositionFromTypeIndex(k, p.offset - seen, assoc);
    }
    seen += size;
  }
  // Next to an inline node, or in an empty block: among the children.
  let child = 0;
  for (let at = 0; child < kids.length && at < p.offset; child++) at += kids[child] instanceof Y.XmlText ? (kids[child] as Y.XmlText).length : 1;
  return Y.createRelativePositionFromTypeIndex(el, child, assoc);
}

const encodePosition = (rp: Y.RelativePosition) => Buffer.from(Y.encodeRelativePosition(rp)).toString("base64");

/**
 * The anchors, in the page the blocks went to, of the comments on passages of the moved blocks (the threads of `from`
 * only). Called in the change that adds the blocks: the positions name what it added.
 */
export function movedAnchors(fragment: Y.XmlFragment, index: number, threads: MovedThread[]): Map<string, { start: string; end: string }> {
  const out = new Map<string, { start: string; end: string }>();
  for (const th of threads) {
    try {
      const start = relativeAt(fragment, index, th.start, 0);
      const end = relativeAt(fragment, index, th.end, -1);
      if (start && end) out.set(th.threadId, { start: encodePosition(start), end: encodePosition(end) });
    } catch {
      // A point that doesn't match the blocks: that thread stays where it was.
    }
  }
  return out;
}

/** Comment threads on the moved blocks go with them, with their replies and whether they are resolved. */
export function moveThreads(db: Db, anchors: Map<string, { start: string; end: string }>, from: string, to: string) {
  for (const [id, anchor] of anchors) {
    db.update(commentThreads)
      .set({ pageId: to, anchorStart: anchor.start, anchorEnd: anchor.end })
      .where(and(eq(commentThreads.id, id), eq(commentThreads.pageId, from)))
      .run();
  }
}
