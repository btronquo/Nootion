import { describe, expect, it } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { calloutFirstLine } from "../src/editor/handleTargets";

// The callout of nodes.ts, as far as its place in the page goes (that module needs a browser).
const Callout = TiptapNode.create({ name: "callout", group: "block", content: "block+", defining: true });
const schema = getSchema([StarterKit, Callout]);
const p = (text: string) => schema.node("paragraph", null, [schema.text(text)]);
const callout = (...blocks: Node[]) => schema.node("callout", null, blocks);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** What the rule takes off the score of the block whose text is `text` (1000: it never gets the handle). */
function deduction(d: Node, text: string): number {
  let result = -1;
  d.descendants((node, pos) => {
    if (result >= 0 || !node.isTextblock || node.textContent !== text) return result < 0;
    const $pos = d.resolve(pos);
    const parent = $pos.parent;
    const index = $pos.index();
    result = calloutFirstLine.evaluate({
      node,
      pos,
      depth: $pos.depth + 1,
      parent,
      index,
      isFirst: index === 0,
      isLast: index === parent.childCount - 1,
      $pos,
      view: null as never,
    } as Parameters<typeof calloutFirstLine.evaluate>[0]);
    return false;
  });
  if (result < 0) throw new Error(`no "${text}"`);
  return result;
}

describe("calloutFirstLine", () => {
  it("gives the handle of a callout's first line to the callout, so it moves as a whole", () => {
    expect(deduction(doc(callout(p("Note"))), "Note")).toBe(1000);
    expect(deduction(doc(callout(p("Title"), p("More"))), "Title")).toBe(1000);
  });

  it("leaves their own handle to the blocks after it, and to blocks outside callouts", () => {
    expect(deduction(doc(callout(p("Title"), p("More"))), "More")).toBe(0);
    expect(deduction(doc(p("Plain"), callout(p("Note"))), "Plain")).toBe(0);
  });
});
