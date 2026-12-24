import * as Y from "yjs";
import { eq, inArray, lte, notInArray } from "drizzle-orm";
import { blockAttachmentId, FILE_BLOCKS, type CellValue, type FileValue } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { attachments, attachmentUnused, pages, syncLinks } from "./db/schema.js";
import { yDocToProsemirrorJSON, type Collab, type ProseMirrorNode } from "./collab.js";
import { fileStore, isFileBusy } from "./files.js";

/**
 * Which attached files are still shown somewhere. A file is named by its id: in page content and history
 * ("/api/attachments/<id>"), covers and icons, file cells ({ id, name }), a site's image, templates, forms…
 * Rather than a list of those places, that may miss the next one, every text column of the database is read, but for
 * the tables that name files without showing them: the files themselves, their search index and highlights, the
 * sync journal and the audit log. A false "still used" only keeps a file; a missed use would lose one.
 */
const NOT_USES =
  /^(attachments|attachment_unused|pdf_highlights|sync_changes|sync_state|audit_events|search_stale|page_tasks_stale|content_text_stale|__drizzle_migrations)$|^sqlite_|_fts/;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const DAY = 24 * 3_600_000;

/** How long a file stays after nothing shows it any more: an undo, a restored page or a late sync can bring it back. */
export const UNUSED_GRACE = 7 * DAY;

interface Column {
  table: string;
  column: string;
  /** The table's column naming the page a row belongs to, if any. */
  pageColumn: string | null;
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const columnsOf = new WeakMap<object, Column[]>();

/** The text columns of the database that may name a file (the schema only changes when the server starts). */
function textColumns(db: Db): Column[] {
  const known = columnsOf.get(db.$client);
  if (known) return known;
  const client = db.$client;
  const tables = client.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  const out: Column[] = [];
  for (const { name } of tables) {
    if (NOT_USES.test(name)) continue;
    const cols = client.prepare("SELECT name, type FROM pragma_table_info(?)").all(name) as { name: string; type: string }[];
    const pageColumn = name === "pages" ? "id" : cols.some((c) => c.name === "page_id") ? "page_id" : null;
    for (const c of cols) if (/^$|TEXT|CHAR|CLOB|JSON/i.test(c.type.trim())) out.push({ table: name, column: c.name, pageColumn });
  }
  columnsOf.set(client, out);
  return out;
}

/** The ids among `ids` that something still shows: the database's text, and the pages being edited right now. */
export function usedAttachmentIds(db: Db, collab: Collab | null, ids: Iterable<string>): Set<string> {
  const wanted = new Set([...ids].map((id) => id.toLowerCase()));
  const used = new Set<string>();
  const scan = (text: string) => {
    for (const m of text.matchAll(UUID)) {
      const id = m[0].toLowerCase();
      if (wanted.has(id)) used.add(id);
    }
  };
  if (!wanted.size) return used;
  for (const { table, column } of textColumns(db)) {
    const rows = db.$client
      .prepare(`SELECT ${quote(column)} FROM ${quote(table)} WHERE ${quote(column)} LIKE '%-%-%-%-%'`)
      .raw()
      .iterate() as Iterable<[unknown]>;
    for (const [value] of rows) if (typeof value === "string") scan(value);
  }
  for (const doc of collab?.documents.values() ?? []) scan(JSON.stringify(yDocToProsemirrorJSON(doc)));
  return new Set([...ids].filter((id) => used.has(id.toLowerCase())));
}

/** Where a file is still shown: pages (by id), and the count of uses that belong to no page (templates…). */
export interface AttachmentUses {
  pageIds: Set<string>;
  elsewhere: number;
}

/**
 * Where a file is still used, but for what deleting it from `except` takes away with it: its file blocks and file
 * cells there. With `history` false, the older versions of pages don't count: deleting a file on purpose makes
 * them show it missing.
 */
export function attachmentUses(db: Db, collab: Collab | null, id: string, opts: { except?: string | null; history?: boolean } = {}): AttachmentUses {
  const uses: AttachmentUses = { pageIds: new Set(), elsewhere: 0 };
  const pattern = `%${id}%`;
  const except = opts.except ?? null;
  for (const { table, column, pageColumn } of textColumns(db)) {
    if (table === "page_snapshots" && opts.history === false) continue;
    // `except`'s content and cells are looked at below, as they will be once the file is out of them.
    const skipExcept = except && table === "pages" && ["content_json", "content_text", "props"].includes(column);
    const sql = `SELECT ${pageColumn ? quote(pageColumn) : "1"} FROM ${quote(table)} WHERE ${quote(column)} LIKE ?` + (skipExcept ? ` AND "id" != ?` : "");
    const rows = db.$client
      .prepare(sql)
      .raw()
      .all(...(skipExcept ? [pattern, except] : [pattern])) as [unknown][];
    for (const [page] of rows) {
      if (pageColumn && typeof page === "string") uses.pageIds.add(page);
      else uses.elsewhere++;
    }
  }
  for (const [pageId, doc] of collab?.documents ?? []) {
    if (pageId !== except && JSON.stringify(yDocToProsemirrorJSON(doc)).includes(id)) uses.pageIds.add(pageId);
  }
  if (except) {
    const content = collab?.documents.get(except);
    const json = content
      ? yDocToProsemirrorJSON(content)
      : (db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, except)).get()?.json as ProseMirrorNode | null);
    const props = db.select({ props: pages.props }).from(pages).where(eq(pages.id, except)).get()?.props ?? null;
    // Left once its blocks and cells are gone: a link to it in a sentence, for instance.
    if ((json && JSON.stringify(withoutFileBlocks(json, id)).includes(id)) || (props && JSON.stringify(withoutFileCells(props, id).props).includes(id)))
      uses.pageIds.add(except);
  }
  return uses;
}

/** A page's content without the blocks that show the file. */
export function withoutFileBlocks(node: ProseMirrorNode, id: string): ProseMirrorNode {
  if (!node.content) return node;
  return { ...node, content: node.content.filter((c) => blockAttachmentId(c) !== id).map((c) => withoutFileBlocks(c, id)) };
}

/** A row's cells without the file: the file cells that list it lose it. */
export function withoutFileCells(props: Record<string, unknown>, id: string): { props: Record<string, unknown>; removed: number } {
  let removed = 0;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (Array.isArray(value) && value.some((v) => isFileValue(v) && v.id === id)) {
      const kept = (value as FileValue[]).filter((v) => !(isFileValue(v) && v.id === id));
      removed += value.length - kept.length;
      if (kept.length) out[key] = kept;
      continue;
    }
    out[key] = value as CellValue;
  }
  return { props: out, removed };
}

const isFileValue = (v: unknown): v is FileValue =>
  !!v && typeof v === "object" && typeof (v as FileValue).id === "string" && typeof (v as FileValue).name === "string";

/**
 * Takes the blocks that show the file out of a page's collaborative document. A block alone in its column, callout
 * or toggle makes way for an empty line, as those can't be left empty.
 */
export function removeFileBlocks(parent: Y.XmlFragment | Y.XmlElement, id: string): number {
  let removed = 0;
  const children = parent.toArray();
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i];
    if (!(child instanceof Y.XmlElement)) continue;
    const attr = Object.hasOwn(FILE_BLOCKS, child.nodeName) ? FILE_BLOCKS[child.nodeName]! : null;
    if (attr && blockAttachmentId({ type: child.nodeName, attrs: { [attr]: child.getAttribute(attr) } }) === id) {
      if (parent instanceof Y.XmlElement && parent.length === 1) parent.insert(i + 1, [new Y.XmlElement("paragraph")]);
      parent.delete(i, 1);
      removed++;
      continue;
    }
    removed += removeFileBlocks(child, id);
  }
  return removed;
}

let sweeping: Promise<number> | null = null;

/**
 * Deletes the files nothing has shown for UNUSED_GRACE (a block deleted, a cell emptied, an image dropped before it
 * was placed): their row, then their file. Each pass notes the files it finds unused, and forgets those used again.
 * One pass at a time. Files of spaces kept in sync with a server (desktop app) are left to that server, which sees
 * every page that may show them.
 */
export function sweepUnusedAttachments(db: Db, collab: Collab | null, dataDir: string, now = new Date()): Promise<number> {
  sweeping ??= (async () => {
    const synced = db
      .select({ ws: syncLinks.workspaceId })
      .from(syncLinks)
      .all()
      .map((r) => r.ws);
    const candidates = db
      .select({ id: attachments.id })
      .from(attachments)
      .innerJoin(pages, eq(pages.id, attachments.pageId))
      .where(synced.length ? notInArray(pages.workspaceId, synced) : undefined)
      .all()
      .map((r) => r.id);
    if (!candidates.length) return 0;
    const used = usedAttachmentIds(db, collab, candidates);
    const unused = candidates.filter((id) => !used.has(id));
    const expired = db.transaction((tx) => {
      for (let i = 0; i < used.size; i += 500)
        tx.delete(attachmentUnused)
          .where(inArray(attachmentUnused.attachmentId, [...used].slice(i, i + 500)))
          .run();
      for (const id of unused) tx.insert(attachmentUnused).values({ attachmentId: id, since: now }).onConflictDoNothing().run();
      const old = tx
        .select({ id: attachmentUnused.attachmentId })
        .from(attachmentUnused)
        .where(lte(attachmentUnused.since, new Date(now.getTime() - UNUSED_GRACE)))
        .all()
        .map((r) => r.id)
        .filter((id) => !used.has(id) && !isFileBusy(id));
      for (let i = 0; i < old.length; i += 500)
        tx.delete(attachments)
          .where(inArray(attachments.id, old.slice(i, i + 500)))
          .run();
      return old;
    });
    const store = fileStore(dataDir);
    for (const id of expired) await store.remove(id);
    return expired.length;
  })().finally(() => {
    sweeping = null;
  });
  return sweeping;
}

/** Since when nothing shows a file, as the last sweep saw; null for a file in use. */
export const unusedSince = (db: Db, id: string) =>
  db.select({ since: attachmentUnused.since }).from(attachmentUnused).where(eq(attachmentUnused.attachmentId, id)).get()?.since ?? null;
