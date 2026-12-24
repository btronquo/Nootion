import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { NestedBlock } from "../src/editor/nestedBlock";
import { BlockAttributes } from "../src/editor/blockAttrs";
import { collapseKey, collapsePlugin, isCollapsed } from "../src/editor/nestedCollapse";

const schema = getSchema([StarterKit, NestedBlock, BlockAttributes]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const n = (...blocks: Node[]) => schema.node("nestedBlock", null, blocks);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

const start = (d: Node) => EditorState.create({ doc: d, schema, plugins: [collapsePlugin("nestedBlock", null)] });
const toggle = (s: EditorState, pos: number) => s.apply(s.tr.setMeta(collapseKey, { toggle: pos }));

describe("folding a parent", () => {
  it("folds and unfolds it, for this reader only (the page doesn't change)", () => {
    const d = doc(p("x"), n(p("a"), p("b")));
    const at = p("x").nodeSize;
    let s = toggle(start(d), at);
    expect(isCollapsed(s, at)).toBe(true);
    expect(s.doc.eq(d)).toBe(true);
    s = toggle(s, at);
    expect(isCollapsed(s, at)).toBe(false);
  });

  it("follows the parent when blocks are added above it", () => {
    let s = toggle(start(doc(n(p("a"), p("b")))), 0);
    s = s.apply(s.tr.insert(0, p("new")));
    expect(isCollapsed(s, p("new").nodeSize)).toBe(true);
  });

  it("remembers a parent with a block id by its id", () => {
    const parent = schema.node("nestedBlock", { blockId: "b1" }, [p("a"), p("b")]);
    const s = toggle(start(doc(parent)), 0);
    expect([...collapseKey.getState(s)!.ids]).toEqual(["b1"]);
    expect(isCollapsed(s, 0)).toBe(true);
  });

  it("unfolds when the caret goes into a hidden child", () => {
    const d = doc(n(p("a"), p("b")));
    let s = toggle(start(d), 0);
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1 + p("a").nodeSize + 1)));
    expect(isCollapsed(s, 0)).toBe(false);
    // In its own block, it stays folded.
    s = toggle(s, 0);
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 2)));
    expect(isCollapsed(s, 0)).toBe(true);
  });
});
