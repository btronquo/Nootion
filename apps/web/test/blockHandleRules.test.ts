import { describe, expect, it } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import type { DragHandleRule } from "@tiptap/extension-drag-handle";
import { firstLineIsBlock, toggleTitleIsBlock } from "../src/editor/handleTargets";

// The callout and toggle of nodes.ts, as far as their place in the page goes (that module needs a browser).
const Callout = TiptapNode.create({ name: "callout", group: "block", content: "block+", defining: true });
const Details = TiptapNode.create({ name: "details", group: "block", content: "detailsSummary detailsContent" });
const DetailsSummary = TiptapNode.create({ name: "detailsSummary", content: "text*" });
const DetailsContent = TiptapNode.create({ name: "detailsContent", content: "block+" });
const schema = getSchema([StarterKit, Callout, Details, DetailsSummary, DetailsContent]);
const p = (text: string) => schema.node("paragraph", null, [schema.text(text)]);
const callout = (...blocks: Node[]) => schema.node("callout", null, blocks);
const quote = (...blocks: Node[]) => schema.node("blockquote", null, blocks);
const toggle = (title: string, ...blocks: Node[]) =>
  schema.node("details", null, [schema.node("detailsSummary", null, [schema.text(title)]), schema.node("detailsContent", null, blocks)]);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** What `rule` takes off the score of the block whose text is `text` (1000: it never gets the handle). */
function deduction(d: Node, text: string, rule: DragHandleRule = firstLineIsBlock): number {
  let result = -1;
  d.descendants((node, pos) => {
    if (result >= 0 || !node.isTextblock || node.textContent !== text) return result < 0;
    const $pos = d.resolve(pos);
    const parent = $pos.parent;
    const index = $pos.index();
    result = rule.evaluate({
      node,
      pos,
      depth: $pos.depth + 1,
      parent,
      index,
      isFirst: index === 0,
      isLast: index === parent.childCount - 1,
      $pos,
      view: null as never,
    } as Parameters<DragHandleRule["evaluate"]>[0]);
    return false;
  });
  if (result < 0) throw new Error(`no "${text}"`);
  return result;
}

describe("firstLineIsBlock", () => {
  it("gives the handle of a callout's or a quote's first line to the block, so it moves as a whole", () => {
    expect(deduction(doc(callout(p("Note"))), "Note")).toBe(1000);
    expect(deduction(doc(callout(p("Title"), p("More"))), "Title")).toBe(1000);
    expect(deduction(doc(quote(p("Said"))), "Said")).toBe(1000);
  });

  it("leaves their own handle to the blocks after it, and to blocks outside them", () => {
    expect(deduction(doc(callout(p("Title"), p("More"))), "More")).toBe(0);
    expect(deduction(doc(quote(p("Said"), p("Then"))), "Then")).toBe(0);
    expect(deduction(doc(p("Plain"), callout(p("Note"))), "Plain")).toBe(0);
  });
});

describe("toggleTitleIsBlock", () => {
  it("gives the handle of a toggle's title to the toggle, and leaves theirs to the blocks in it", () => {
    expect(deduction(doc(toggle("Title", p("Inside"))), "Title", toggleTitleIsBlock)).toBe(1000);
    expect(deduction(doc(toggle("Title", p("Inside"))), "Inside", toggleTitleIsBlock)).toBe(0);
  });
});
