import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";

/** A column with nothing left in it: a single empty line. */
export function isEmptyColumn(column: Node): boolean {
  return column.childCount === 1 && column.firstChild!.type.name === "paragraph" && column.firstChild!.content.size === 0;
}

/**
 * Removes the column `index` of the columns block at `columnsPos`. With a single column left, its blocks take the place
 * of the columns block.
 */
export function removeColumn(tr: Transaction, columnsPos: number, index: number): Transaction {
  const columns = tr.doc.nodeAt(columnsPos);
  if (!columns || columns.type.name !== "columns" || index >= columns.childCount) return tr;
  if (columns.childCount <= 2) {
    const rest = columns.child(index === 0 ? 1 : 0);
    return tr.replaceWith(columnsPos, columnsPos + columns.nodeSize, rest.content);
  }
  let from = columnsPos + 1;
  for (let i = 0; i < index; i++) from += columns.child(i).nodeSize;
  return tr.delete(from, from + columns.child(index).nodeSize);
}

/**
 * The columns that a drop emptied: they had blocks in `before`, and after `mapping` their only block was moved out.
 * Returned as the place of their columns block and their index, last ones first (so removing them in that order keeps
 * the other places right).
 */
export function columnsEmptiedBy(before: Node, after: Node, mapping: Mapping): { columnsPos: number; index: number }[] {
  const found: { columnsPos: number; index: number }[] = [];
  before.descendants((node, pos) => {
    if (node.type.name !== "column") return true;
    if (isEmptyColumn(node)) return false;
    const result = mapping.mapResult(pos, 1);
    if (result.deleted) return false;
    const $pos = after.resolve(result.pos);
    const now = $pos.nodeAfter;
    if (now?.type.name === "column" && $pos.parent.type.name === "columns" && isEmptyColumn(now))
      found.push({ columnsPos: $pos.before(), index: $pos.index() });
    return false;
  });
  return found.sort((a, b) => b.columnsPos - a.columnsPos || b.index - a.index);
}

/**
 * A block dragged out of a column, where it was alone, left the column empty: the column goes away as Notion's does,
 * and with a single column left, its blocks take the place of the columns. A column emptied another way (its text
 * deleted) stays, to be written in again.
 */
export const closeEmptiedColumns = new Plugin({
  key: new PluginKey("closeEmptiedColumns"),
  appendTransaction(transactions, oldState, newState) {
    if (!transactions.some((t) => t.getMeta("uiEvent") === "drop" && t.docChanged)) return null;
    const mapping = new Mapping();
    for (const t of transactions) mapping.appendMapping(t.mapping);
    const emptied = columnsEmptiedBy(oldState.doc, newState.doc, mapping);
    if (!emptied.length) return null;
    const tr = newState.tr;
    for (const { columnsPos, index } of emptied) removeColumn(tr, columnsPos, index);
    return tr.docChanged ? tr : null;
  },
});
