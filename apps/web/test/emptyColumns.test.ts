import { describe, expect, it } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { closeEmptiedColumns, removeColumn } from "../src/editor/emptyColumns";

// The columns of nodes.ts, as far as their place in the page goes (that module needs a browser).
const Columns = TiptapNode.create({ name: "columns", group: "block", content: "column+", isolating: true });
const Column = TiptapNode.create({ name: "column", content: "block+", isolating: true });
const schema = getSchema([StarterKit, Columns, Column]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const col = (...blocks: Node[]) => schema.node("column", null, blocks);
const cols = (...columns: Node[]) => schema.node("columns", null, columns);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** The page as text: a column's blocks in [ ], the columns' in { }. */
function show(n: Node): string {
  if (n.type.name === "columns") return `{${n.children.map(show).join(" ")}}`;
  if (n.type.name === "column") return `[${n.children.map(show).join(" ")}]`;
  if (n.type.name === "doc") return n.children.map(show).join(" ");
  return n.textContent || "·";
}

/** Where the block whose text is `text` starts. */
function at(d: Node, text: string): number {
  let found = -1;
  d.descendants((node, pos) => {
    if (found < 0 && node.isTextblock && node.textContent === text) found = pos;
    return found < 0;
  });
  return found;
}

/** Moves the block `text` to the end of the page, as a drop does (or as typing does, without `drop`). */
function moveToEnd(d: Node, text: string, drop = true): string {
  const state = EditorState.create({ doc: d, plugins: [closeEmptiedColumns] });
  const from = at(d, text);
  const node = d.nodeAt(from)!;
  const tr = state.tr.insert(d.content.size, node).delete(from, from + node.nodeSize);
  if (drop) tr.setMeta("uiEvent", "drop");
  return show(state.apply(tr).doc);
}

describe("closeEmptiedColumns", () => {
  it("removes the column a dragged block leaves empty, and the columns when one is left", () => {
    expect(moveToEnd(doc(p("Top"), cols(col(p("A")), col(p("B")), col(p("C")))), "A")).toBe("Top {[B] [C]} A");
    expect(moveToEnd(doc(p("Top"), cols(col(p("A")), col(p("B")))), "B")).toBe("Top A B");
  });

  it("keeps a column that still has blocks, one already empty, and those emptied without a drop", () => {
    expect(moveToEnd(doc(p("Top"), cols(col(p("A"), p("A2")), col(p("B")))), "A")).toBe("Top {[A2] [B]} A");
    expect(moveToEnd(doc(p("Top"), cols(col(p("")), col(p("B")), col(p("C")))), "C")).toBe("Top {[·] [B]} C");
    expect(moveToEnd(doc(p("Top"), cols(col(p("A")), col(p("B")))), "B", false)).toBe("Top {[A] [·]} B");
  });
});

describe("removeColumn", () => {
  it("leaves the blocks of the last column in the page", () => {
    const d = doc(p("Top"), cols(col(p("A"), p("A2")), col(p(""))));
    const state = EditorState.create({ doc: d });
    expect(show(removeColumn(state.tr, at(d, "Top") + d.child(0).nodeSize, 1).doc)).toBe("Top A A2");
  });
});
