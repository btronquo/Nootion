import { z } from "zod";

/**
 * Blocks of a page as the history compares and restores them: each top-level block, except lists, whose items are
 * taken one by one (restoring one item of a long list shouldn't bring the whole old list back).
 */

export interface HistoryNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: unknown[];
  content?: HistoryNode[];
}

/** Where a block is: `[index]` at the top of the page, `[list, item]` for an item of a list. */
export type BlockPath = [number] | [number, number];

export interface HistoryBlock {
  path: BlockPath;
  node: HistoryNode;
  /** The list holding it, for a list item. */
  list?: HistoryNode;
}

export const HISTORY_LISTS = ["bulletList", "orderedList", "taskList"];

/** Attributes that change without the block changing for the reader: who edited it last, its anchor. */
const VOLATILE = new Set(["blockId", "editedBy", "editedByName", "editedAt"]);

function stable(node: HistoryNode): unknown {
  const attrs = node.attrs ? Object.fromEntries(Object.entries(node.attrs).filter(([k, v]) => !VOLATILE.has(k) && v != null)) : undefined;
  return {
    type: node.type,
    text: node.text,
    attrs: attrs && Object.keys(attrs).length ? attrs : undefined,
    marks: node.marks?.length ? node.marks : undefined,
    content: node.content?.length ? node.content.map(stable) : undefined,
  };
}

/** A key two blocks share when they read the same. */
export const blockKey = (node: HistoryNode) => JSON.stringify(stable(node));

export function historyBlocks(doc: HistoryNode | null | undefined): HistoryBlock[] {
  const out: HistoryBlock[] = [];
  (doc?.content ?? []).forEach((node, i) => {
    if (HISTORY_LISTS.includes(node.type) && node.content?.length) node.content.forEach((item, k) => out.push({ path: [i, k], node: item, list: node }));
    else out.push({ path: [i], node });
  });
  return out;
}

/** The block at a path, if there is one. */
export function blockAt(doc: HistoryNode | null | undefined, path: readonly number[]): HistoryBlock | null {
  const top = doc?.content?.[path[0]!];
  if (!top) return null;
  if (path.length === 1) return HISTORY_LISTS.includes(top.type) ? null : { path: [path[0]!], node: top };
  if (!HISTORY_LISTS.includes(top.type)) return null;
  const item = top.content?.[path[1]!];
  return item ? { path: [path[0]!, path[1]!], node: item, list: top } : null;
}

export type BlockChange = { kind: "same" | "added" | "removed"; block: HistoryBlock; replaces?: HistoryBlock };

/**
 * What changed between two versions, block by block (longest common subsequence). A removed block that sits where
 * an added one now is, is the older form of that block: it carries `replaces`, the block it became.
 */
export function diffBlocks(before: HistoryNode | null | undefined, after: HistoryNode | null | undefined): BlockChange[] {
  const a = historyBlocks(before);
  const b = historyBlocks(after);
  const ka = a.map((x) => blockKey(x.node));
  const kb = b.map((x) => blockKey(x.node));
  const n = a.length;
  const m = b.length;
  const out: BlockChange[] = [];
  if (n * m > 4_000_000) {
    out.push(...a.map((block) => ({ kind: "removed" as const, block })), ...b.map((block) => ({ kind: "added" as const, block })));
    return out;
  }
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = ka[i] === kb[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  let i = 0;
  let j = 0;
  // Removed and added blocks of one stretch of changes, paired in order.
  let removed: BlockChange[] = [];
  let added: BlockChange[] = [];
  const flush = () => {
    removed.forEach((r, k) => {
      const now = added[k];
      // Only blocks of the same kind are versions of each other (a list item stays a list item).
      if (now && now.block.path.length === r.block.path.length && now.block.node.type === r.block.node.type) r.replaces = now.block;
    });
    out.push(...removed, ...added);
    removed = [];
    added = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && ka[i] === kb[j]) {
      flush();
      out.push({ kind: "same", block: b[j]! });
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) added.push({ kind: "added", block: b[j++]! });
    else removed.push({ kind: "removed", block: a[i++]! });
  }
  flush();
  return out;
}

const blockPath = z.array(z.number().int().min(0)).min(1).max(2);

/** Puts one block of a version back into the page: `path` in that version, and the block it became, if any. */
export const restoreBlockInput = z.object({
  path: blockPath,
  replaces: z.object({ versionId: z.string().min(1), path: blockPath }).optional(),
});
export type RestoreBlockInput = z.infer<typeof restoreBlockInput>;

/** What restoring a block did: put it back, took the place of the block it became, or nothing (it is still there). */
export type RestoreBlockResult = { result: "inserted" | "replaced" | "already" };
