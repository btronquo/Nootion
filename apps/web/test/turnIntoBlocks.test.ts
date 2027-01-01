// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import type { Node } from "@tiptap/pm/model";
import { baseExtensions } from "../src/editor/extensions";
import { currentKindOf, turnInto, turnIntoBlocks, type Block } from "../src/editor/blockActions";
import { blockRange, blocksIn, selectBlocks, textSelectionBlocks } from "../src/editor/blockSelection";

const editors: Editor[] = [];
function open(content: JSONContent[]) {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: baseExtensions({ collaborative: false, plugins: [] }),
    content: { type: "doc", content },
  });
  editors.push(editor);
  return editor;
}
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

const p = (text: string, attrs?: Record<string, unknown>): JSONContent => ({
  type: "paragraph",
  ...(attrs ? { attrs } : {}),
  content: [{ type: "text", text }],
});
const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const bullets = (...items: string[]): JSONContent => ({ type: "bulletList", content: items.map((i) => ({ type: "listItem", content: [p(i)] })) });

/** The blocks of the page: their kind (h1…h4 for headings) and their text. */
function outline(doc: Node): string[] {
  const out: string[] = [];
  doc.forEach((n) => {
    if (n.type.name === "heading") out.push(`h${n.attrs.level}:${n.textContent}`);
    else if (["bulletList", "orderedList", "taskList"].includes(n.type.name)) {
      const items: string[] = [];
      n.forEach((i) => items.push(i.textContent));
      out.push(`${n.type.name}[${items.join(",")}]`);
    } else if (n.type.name === "paragraph" && !n.textContent) return;
    else out.push(`${n.type.name}:${n.textContent}`);
  });
  return out;
}

/** The blocks of the page from the index-th to the one before `end`. */
function pageBlocks(editor: Editor, start: number, end: number): Block[] {
  const out: Block[] = [];
  editor.state.doc.forEach((node, pos, i) => {
    if (i >= start && i < end) out.push({ node, pos });
  });
  return out;
}

describe("heading 4", () => {
  it("is a heading of the page, and a block can be turned into it", () => {
    const editor = open([p("a")]);
    turnInto(editor, { node: editor.state.doc.child(0), pos: 0 }, "h4");
    expect(outline(editor.state.doc)).toEqual(["h4:a"]);
    expect(editor.getHTML()).toContain("<h4");
  });
});

describe("turning several blocks at once", () => {
  it("turns each of them into a heading, in one step", () => {
    const editor = open([p("a"), p("b"), p("c"), p("d")]);
    turnIntoBlocks(editor, pageBlocks(editor, 0, 3), "h2");
    expect(outline(editor.state.doc)).toEqual(["h2:a", "h2:b", "h2:c", "paragraph:d"]);
    // Still selected, so another action can follow.
    const r = blockRange(editor.state.selection)!;
    expect(blocksIn(editor.state.doc, r).map((b) => b.node.textContent)).toEqual(["a", "b", "c"]);
    editor.commands.undo();
    expect(outline(editor.state.doc)).toEqual(["paragraph:a", "paragraph:b", "paragraph:c", "paragraph:d"]);
  });

  it("makes them the items of one list, numbered in order", () => {
    const editor = open([p("a"), h(1, "b"), p("c")]);
    turnIntoBlocks(editor, pageBlocks(editor, 0, 3), "orderedList");
    expect(outline(editor.state.doc)).toEqual(["orderedList[a,b,c]"]);
    const r = blockRange(editor.state.selection)!;
    expect(blocksIn(editor.state.doc, r).map((b) => b.node.textContent)).toEqual(["a", "b", "c"]);
  });

  it("turns the items of a list back into text, and a list into another kind", () => {
    const editor = open([bullets("a", "b", "c")]);
    const items = (): Block[] => {
      const out: Block[] = [];
      editor.state.doc.child(0).forEach((node, offset) => out.push({ node, pos: 1 + offset }));
      return out;
    };
    turnIntoBlocks(editor, items(), "taskList");
    expect(outline(editor.state.doc)).toEqual(["taskList[a,b,c]"]);
    turnIntoBlocks(editor, items(), "paragraph");
    expect(outline(editor.state.doc)).toEqual(["paragraph:a", "paragraph:b", "paragraph:c"]);
  });

  it("joins the list just above, as a single block does", () => {
    const editor = open([bullets("x"), p("a"), p("b"), p("c")]);
    turnIntoBlocks(editor, pageBlocks(editor, 1, 3), "bulletList");
    expect(outline(editor.state.doc)).toEqual(["bulletList[x,a,b]", "paragraph:c"]);
    const r = blockRange(editor.state.selection)!;
    expect(blocksIn(editor.state.doc, r).map((b) => b.node.textContent)).toEqual(["a", "b"]);
  });

  it("keeps each block's color and links", () => {
    const editor = open([p("a", { color: "red", blockId: "one" }), p("b", { color: "blue", blockId: "two" })]);
    turnIntoBlocks(editor, pageBlocks(editor, 0, 2), "h3");
    const [a, b] = [editor.state.doc.child(0), editor.state.doc.child(1)];
    expect([a.attrs.color, a.attrs.blockId, b.attrs.color, b.attrs.blockId]).toEqual(["red", "one", "blue", "two"]);
  });

  it("skips the blocks that aren't text", () => {
    const editor = open([p("a"), { type: "horizontalRule" }, p("b")]);
    turnIntoBlocks(editor, pageBlocks(editor, 0, 3), "blockquote");
    expect(outline(editor.state.doc)).toEqual(["blockquote:a", "horizontalRule:", "blockquote:b"]);
  });

  it("ticks the kind they all are, none when they differ", () => {
    const editor = open([h(2, "a"), h(2, "b"), p("c")]);
    expect(currentKindOf(pageBlocks(editor, 0, 2))).toBe("h2");
    expect(currentKindOf(pageBlocks(editor, 0, 3))).toBeNull();
  });
});

describe("text highlighted across several blocks", () => {
  it("becomes a selection of those blocks", () => {
    const editor = open([p("one"), p("two"), p("three"), p("four")]);
    const { doc } = editor.state;
    // From inside "two" to inside "three".
    const sel = TextSelection.create(doc, 7, 13);
    const blocks = textSelectionBlocks(doc, sel)!;
    expect(blocksIn(doc, { from: blocks.from, to: blocks.to, depth: 0 }).map((b) => b.node.textContent)).toEqual(["two", "three"]);
  });

  it("leaves out a line it only reaches the start of", () => {
    const editor = open([p("one"), p("two"), p("three")]);
    const { doc } = editor.state;
    // All of "one" and "two", up to the start of "three" (a triple click, Shift+↓).
    const sel = TextSelection.create(doc, 1, 11);
    const blocks = textSelectionBlocks(doc, sel)!;
    expect(blocksIn(doc, { from: blocks.from, to: blocks.to, depth: 0 }).map((b) => b.node.textContent)).toEqual(["one", "two"]);
  });

  it("is nothing within a single block", () => {
    const editor = open([p("one"), p("two")]);
    expect(textSelectionBlocks(editor.state.doc, TextSelection.create(editor.state.doc, 1, 3))).toBeNull();
  });

  it("takes the items of one list", () => {
    const editor = open([bullets("a", "b", "c")]);
    const { doc } = editor.state;
    const sel = TextSelection.create(doc, 3, 9);
    const blocks = textSelectionBlocks(doc, sel)!;
    expect(blocks.$from.depth).toBe(1);
    expect(blocksIn(doc, { from: blocks.from, to: blocks.to, depth: 1 }).map((b) => b.node.textContent)).toEqual(["a", "b"]);
    // Usable as any block selection.
    const tr = selectBlocks(editor.state.tr, blocks.from, blocks.to);
    expect(blockRange(tr.selection)).not.toBeNull();
  });
});
