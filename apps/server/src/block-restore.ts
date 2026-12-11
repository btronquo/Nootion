import * as Y from "yjs";
import { blockAt, blockKey, HISTORY_LISTS, historyBlocks, type HistoryBlock, type HistoryNode } from "@nootion/shared";
import { CONTENT_FIELD, fillY, type ProseMirrorNode } from "./collab.js";

/** What putting one block of an older version back does to the page as it is now. */
export type BlockPlan =
  { kind: "already" } | { kind: "replace"; path: number[]; node: ProseMirrorNode } | { kind: "insert"; path: number[]; node: ProseMirrorNode };

const isList = (n: HistoryNode | undefined) => !!n && HISTORY_LISTS.includes(n.type);

/** Where a top-level block of the older version is in the page now (a list: where one of its items is). */
function findTop(live: HistoryNode, node: HistoryNode): number | null {
  const blocks = historyBlocks(live);
  if (isList(node)) {
    for (const item of node.content ?? []) {
      const key = blockKey(item);
      const hit = blocks.find((b) => b.path.length === 2 && b.list?.type === node.type && blockKey(b.node) === key);
      if (hit) return hit.path[0];
    }
    return null;
  }
  const key = blockKey(node);
  return blocks.find((b) => b.path.length === 1 && blockKey(b.node) === key)?.path[0] ?? null;
}

/**
 * The nearest neighbour of item `index` (among `count`) that is still in the page, looking both ways; the one before
 * wins a tie. `find` says where a neighbour is now.
 */
function nearest(count: number, index: number, find: (i: number) => number | null): { at: number; after: boolean } | null {
  for (let d = 1; d < Math.max(index + 1, count - index); d++) {
    const before = index - d >= 0 ? find(index - d) : null;
    if (before !== null) return { at: before, after: true };
    const after = index + d < count ? find(index + d) : null;
    if (after !== null) return { at: after, after: false };
  }
  return null;
}

/** Where a block goes at the top of the page: next to the nearest block around it that is still there. */
function topPosition(live: HistoryNode, old: HistoryNode, index: number): number {
  const before = old.content ?? [];
  const hit = nearest(before.length, index, (i) => findTop(live, before[i]!));
  if (hit) return hit.after ? hit.at + 1 : hit.at;
  // Nothing around it is left: at the end, before the empty line people type on.
  const content = live.content ?? [];
  const last = content[content.length - 1];
  return last && content.length > 1 && last.type === "paragraph" && !last.content?.length ? content.length - 1 : content.length;
}

function blockIds(node: HistoryNode, out = new Set<string>()): Set<string> {
  if (typeof node.attrs?.blockId === "string") out.add(node.attrs.blockId);
  for (const c of node.content ?? []) blockIds(c, out);
  return out;
}

/** A copy without the anchors (`blockId`) that a block of the page already uses: two blocks can't share one. */
function withoutTakenIds(node: HistoryNode, taken: Set<string>): ProseMirrorNode {
  const attrs = node.attrs && typeof node.attrs.blockId === "string" && taken.has(node.attrs.blockId) ? { ...node.attrs, blockId: null } : node.attrs;
  return {
    ...(node as ProseMirrorNode),
    ...(attrs ? { attrs } : {}),
    ...(node.content ? { content: node.content.map((c) => withoutTakenIds(c, taken)) } : {}),
  };
}

/**
 * Works out how to put back the block at `path` of the `old` version into the page as it is now (`live`). When
 * `replaces` (the block it became in a later version) is still in the page, it takes that block's place; else it
 * goes back near the blocks that surrounded it. Returns null when the old version has no block there.
 */
export function planBlockRestore(live: HistoryNode, old: HistoryNode, path: number[], replaces?: { doc: HistoryNode; path: number[] }): BlockPlan | null {
  const block = blockAt(old, path);
  if (!block) return null;
  const blocks = historyBlocks(live);
  const key = blockKey(block.node);
  const depth = block.path.length;
  if (blocks.some((b) => b.path.length === depth && blockKey(b.node) === key)) return { kind: "already" };

  if (replaces) {
    const target = blockAt(replaces.doc, replaces.path);
    if (target && target.path.length === depth && target.node.type === block.node.type) {
      const targetKey = blockKey(target.node);
      const hit = blocks.find((b) => b.path.length === depth && blockKey(b.node) === targetKey);
      if (hit) {
        // The block it replaces gives up its anchors, so links to them keep working.
        const taken = blockIds(live);
        for (const id of blockIds(hit.node)) taken.delete(id);
        const node = withoutTakenIds(block.node, taken);
        const anchor = hit.node.attrs?.blockId;
        if (typeof anchor === "string") node.attrs = { ...node.attrs, blockId: anchor };
        return { kind: "replace", path: hit.path, node };
      }
    }
  }

  const taken = blockIds(live);
  if (depth === 2) {
    const [index, item] = block.path as [number, number];
    const items = block.list!.content ?? [];
    const findItem = (n: HistoryNode) => {
      const k = blockKey(n);
      return blocks.find((b) => b.path.length === 2 && b.list?.type === block.list!.type && blockKey(b.node) === k);
    };
    const found = new Map<number, HistoryBlock>();
    const hit = nearest(items.length, item, (q) => {
      const b = findItem(items[q]!);
      if (!b) return null;
      found.set(b.path[1]!, b);
      return b.path[1]!;
    });
    if (hit) {
      const b = found.get(hit.at)!;
      return { kind: "insert", path: [b.path[0], hit.after ? hit.at + 1 : hit.at], node: withoutTakenIds(block.node, taken) };
    }
    // The whole list is gone: the item comes back in a list of its own, where the list was.
    const list: HistoryNode = { ...block.list!, content: [block.node] };
    return { kind: "insert", path: [topPosition(live, old, index)], node: withoutTakenIds(list, taken) };
  }
  return { kind: "insert", path: [topPosition(live, old, block.path[0])], node: withoutTakenIds(block.node, taken) };
}

/** Carries out a plan on the page's Yjs document. */
export function applyBlockPlan(doc: Y.Doc, plan: BlockPlan) {
  if (plan.kind === "already") return;
  const fragment = doc.getXmlFragment(CONTENT_FIELD);
  doc.transact(() => {
    const parent = plan.path.length === 1 ? fragment : (fragment.get(plan.path[0]!) as Y.XmlElement);
    const at = plan.path[plan.path.length - 1]!;
    if (plan.kind === "replace") parent.delete(at, 1);
    fillY(parent, [plan.node], at);
  });
}
