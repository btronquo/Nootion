import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { indent, joinBackward, joinForward, lineAbove, NestedBlock, outdent, unwrapLonely } from "../src/editor/nestedBlock";
import { moveRange, selectBlocks } from "../src/editor/blockSelection";

const schema = getSchema([StarterKit, NestedBlock]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const h = (text: string) => schema.node("heading", { level: 2 }, [schema.text(text)]);
const img = () => schema.node("horizontalRule");
const n = (...blocks: Node[]) => schema.node("nestedBlock", null, blocks);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** The page as an outline: one line per block of text, two spaces per level under a parent. */
function outline(d: Node): string[] {
  const out: string[] = [];
  const walk = (node: Node, level: number) =>
    node.forEach((c, _, i) => {
      if (c.type.name === "nestedBlock") {
        c.forEach((cc, __, j) => (j === 0 ? out.push("  ".repeat(level) + label(cc)) : walk(schema.node("doc", null, [cc]), level + 1)));
        return;
      }
      void i;
      out.push("  ".repeat(level) + label(c));
    });
  walk(d, 0);
  return out;
}
const label = (c: Node) => (c.type.name === "horizontalRule" ? "—" : c.type.name === "heading" ? `# ${c.textContent}` : c.textContent || "·");

/** Where the text `text` starts (or ends, with `end`). */
function at(d: Node, text: string, end = false): number {
  let found = -1;
  d.descendants((node, pos) => {
    if (found < 0 && node.isTextblock && node.textContent === text) found = pos + 1 + (end ? node.content.size : 0);
    return found < 0;
  });
  if (found < 0) throw new Error(`no "${text}"`);
  return found;
}

/** Runs a command with the caret in `text` (at its start, or its end). */
function run(d: Node, text: string, cmd: (s: EditorState, dispatch: (tr: Transaction) => void) => boolean, end = false) {
  let state = EditorState.create({ doc: d, schema });
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at(d, text, end))));
  let next = state;
  const done = cmd(state, (tr) => (next = state.apply(tr)));
  return { done, doc: next.doc, caret: next.selection.from, state: next };
}

describe("Tab: under the block above", () => {
  it("puts a block under the one above it", () => {
    const r = run(doc(p("a"), p("b"), p("c")), "b", indent);
    expect(r.done).toBe(true);
    expect(outline(r.doc)).toEqual(["a", "  b", "c"]);
    // The caret stays in its text.
    expect(r.doc.textBetween(r.caret, r.caret + 1)).toBe("b");
  });

  it("puts it after the children the block above already has", () => {
    const r = run(doc(n(p("a"), p("b")), p("c")), "c", indent);
    expect(outline(r.doc)).toEqual(["a", "  b", "  c"]);
  });

  it("goes one level deeper under the child above it", () => {
    const r = run(doc(n(p("a"), p("b"), p("c"))), "c", indent);
    expect(outline(r.doc)).toEqual(["a", "  b", "    c"]);
  });

  it("moves a parent with its children", () => {
    const r = run(doc(p("a"), n(p("b"), p("c"))), "b", indent);
    expect(outline(r.doc)).toEqual(["a", "  b", "    c"]);
  });

  it("does nothing for the first block, nor for the first child", () => {
    expect(run(doc(p("a"), p("b")), "a", indent).done).toBe(false);
    expect(run(doc(n(p("a"), p("b"))), "b", indent).done).toBe(false);
  });

  it("moves the selected blocks together", () => {
    const d = doc(p("a"), p("b"), p("c"));
    let state = EditorState.create({ doc: d, schema });
    state = state.apply(selectBlocks(state.tr, d.child(0).nodeSize, d.content.size));
    let next = state;
    indent(state, (tr) => (next = state.apply(tr)));
    expect(outline(next.doc)).toEqual(["a", "  b", "  c"]);
  });

  it("keeps a heading as the parent", () => {
    const r = run(doc(h("Title"), p("b")), "b", indent);
    expect(outline(r.doc)).toEqual(["# Title", "  b"]);
  });
});

describe("Shift+Tab: back out", () => {
  it("puts a child after its parent, and the blocks below it under it", () => {
    const r = run(doc(n(p("a"), p("b"), p("c"), p("d"))), "b", outdent);
    expect(outline(r.doc)).toEqual(["a", "b", "  c", "  d"]);
  });

  it("turns a parent left without children back into its block", () => {
    const r = run(doc(n(p("a"), p("b")), p("c")), "b", outdent);
    expect(r.doc.toJSON()).toEqual(doc(p("a"), p("b"), p("c")).toJSON());
  });

  it("keeps the children of the block it takes out", () => {
    const r = run(doc(n(p("a"), n(p("b"), p("c")), p("d"))), "b", outdent);
    expect(outline(r.doc)).toEqual(["a", "b", "  c", "  d"]);
  });

  it("does nothing for a block that isn't under another one", () => {
    expect(run(doc(p("a"), p("b")), "b", outdent).done).toBe(false);
    expect(run(doc(n(p("a"), p("b"))), "a", outdent).done).toBe(false);
  });
});

describe("Backspace, Delete and Enter next to a parent", () => {
  it("joins a parent's text to the line above, and keeps its children under it", () => {
    const r = run(doc(p("a"), n(p("b"), p("c"))), "b", joinBackward);
    expect(r.done).toBe(true);
    expect(outline(r.doc)).toEqual(["ab", "  c"]);
    expect(r.caret).toBe(at(r.doc, "ab") + 1);
  });

  it("joins a line to the last child shown above it", () => {
    const r = run(doc(n(p("a"), p("b")), p("c")), "c", joinBackward);
    expect(outline(r.doc)).toEqual(["a", "  bc"]);
  });

  it("joins with Delete at the end of the line above a parent", () => {
    const r = run(doc(p("a"), n(p("b"), p("c"))), "a", joinForward, true);
    expect(outline(r.doc)).toEqual(["ab", "  c"]);
  });

  it("joins with Delete at the end of a parent's last child", () => {
    const r = run(doc(n(p("a"), p("b")), p("c")), "b", joinForward, true);
    expect(outline(r.doc)).toEqual(["a", "  bc"]);
  });

  it("leaves other joins to the editor", () => {
    expect(run(doc(p("a"), p("b")), "b", joinBackward).done).toBe(false);
    expect(run(doc(n(p("a"), p("b"), p("c"))), "c", joinBackward).done).toBe(false);
  });

  it("selects a block without text above, as the editor does", () => {
    const r = run(doc(n(p("a"), img()), p("c")), "c", joinBackward);
    expect(r.done).toBe(true);
    expect(r.state.selection.from).toBe(1 + p("a").nodeSize);
  });

  it("adds a line above a parent with Enter at the start of its text", () => {
    const r = run(doc(n(p("a"), p("b"))), "a", lineAbove);
    expect(outline(r.doc)).toEqual(["·", "a", "  b"]);
    expect(r.caret).toBe(at(r.doc, "a"));
    expect(run(doc(n(p("a"), p("b"))), "b", lineAbove).done).toBe(false);
  });
});

describe("tidying and moving", () => {
  it("turns parents left alone back into their block", () => {
    const state = EditorState.create({ doc: doc(n(p("a")), p("b"), n(p("c"), n(p("d")))), schema });
    const tr = unwrapLonely(state)!;
    expect(tr.doc.toJSON()).toEqual(doc(p("a"), p("b"), n(p("c"), p("d"))).toJSON());
  });

  it("doesn't move a child above its parent's own block", () => {
    const d = doc(n(p("a"), p("b"), p("c")));
    const state = EditorState.create({ doc: d, schema });
    const from = 1 + p("a").nodeSize;
    expect(moveRange(state, { from, to: from + p("b").nodeSize, depth: 1 }, -1)).toBeNull();
    const down = moveRange(state, { from, to: from + p("b").nodeSize, depth: 1 }, 1)!;
    expect(outline(down.doc)).toEqual(["a", "  c", "  b"]);
  });
});
