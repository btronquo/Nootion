import { describe, expect, it } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { blocksToMove, linksTo, removeMoved } from "../src/editor/moveToPage";

// The page link as the editor knows it (without its view).
const PageLink = TiptapNode.create({
  name: "pageLink",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ pageId: { default: null }, title: { default: "" } }),
});
const schema = getSchema([StarterKit, TaskList, TaskItem, PageLink]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const link = (pageId: string) => schema.node("paragraph", null, [schema.node("pageLink", { pageId, title: "Sous-page" })]);
const li = (text: string) => schema.node("listItem", null, [p(text)]);
const ul = (...items: string[]) => schema.node("bulletList", null, items.map(li));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** Where the index-th block of the page starts. */
const at = (d: Node, index: number) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
  return pos;
};
const texts = (nodes: Node[] | null) => nodes?.map((n) => `${n.type.name}:${n.textContent}`);

describe("moving blocks to another page", () => {
  it("takes the dragged blocks as they are", () => {
    const d = doc(p("a"), p("b"), p("c"), link("sub"));
    expect(texts(blocksToMove(d, at(d, 0), at(d, 2)))).toEqual(["paragraph:a", "paragraph:b"]);
  });

  it("puts items of a list in a list like theirs", () => {
    const d = doc(ul("x", "y", "z"), link("sub"));
    // The second and third items.
    const from = 1 + li("x").nodeSize;
    const to = d.child(0).nodeSize - 1;
    const nodes = blocksToMove(d, from, to);
    expect(texts(nodes)).toEqual(["bulletList:yz"]);
    expect(nodes![0].childCount).toBe(2);
  });

  it("takes nothing from an empty range", () => {
    const d = doc(p("a"));
    expect(blocksToMove(d, 1, 1)).toBeNull();
  });

  it("knows the line holding the link itself", () => {
    const d = doc(p("a"), link("sub"));
    expect(linksTo(blocksToMove(d, at(d, 0), at(d, 2))!, "sub")).toBe(true);
    expect(linksTo(blocksToMove(d, at(d, 0), at(d, 1))!, "sub")).toBe(false);
    expect(linksTo(blocksToMove(d, at(d, 1), at(d, 2))!, "other")).toBe(false);
  });

  it("takes the blocks off the page once moved, and a list left empty with them", () => {
    const d = doc(p("a"), p("b"), link("sub"));
    const state = EditorState.create({ doc: d, schema });
    const after = state.apply(removeMoved(state, { from: at(d, 0), to: at(d, 2) }));
    expect(texts([...Array(after.doc.childCount).keys()].map((i) => after.doc.child(i)))).toEqual(["paragraph:"]);
    expect(after.doc.child(0).child(0).type.name).toBe("pageLink");

    const list = doc(p("a"), ul("x", "y"), link("sub"));
    const s2 = EditorState.create({ doc: list, schema });
    const items = { from: at(list, 1) + 1, to: at(list, 2) - 1 };
    const next = s2.apply(removeMoved(s2, items));
    expect(next.doc.childCount).toBe(2);
    expect(next.doc.child(0).textContent).toBe("a");
  });
});
