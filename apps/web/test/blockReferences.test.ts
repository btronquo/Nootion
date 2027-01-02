// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { BlockAttributes } from "../src/editor/blockAttrs";
import { BlockMention, BlockReferenceBadges, blockLinkOf, blockReferencesKey, citationAt, setBlockReferenceCounts } from "../src/editor/blockReferences";

describe("links to blocks pasted as references", () => {
  const origin = "https://notes.example.org";
  it("are links to a block of this site, alone", () => {
    expect(blockLinkOf(`${origin}/page/p-1#block-b-2`, origin)).toEqual({ pageId: "p-1", blockId: "b-2" });
    expect(blockLinkOf(`  ${origin}/page/p-1#block-b-2\n`, origin)).toEqual({ pageId: "p-1", blockId: "b-2" });
    expect(blockLinkOf(`${origin}/page/p-1`, origin)).toBeNull();
    expect(blockLinkOf(`https://other.example.org/page/p-1#block-b-2`, origin)).toBeNull();
    expect(blockLinkOf(`voir ${origin}/page/p-1#block-b-2`, origin)).toBeNull();
  });
});

describe("counts of blocks cited elsewhere", () => {
  const editor = () =>
    new Editor({
      extensions: [StarterKit, BlockAttributes, BlockMention.configure({ live: false }), BlockReferenceBadges],
      content: {
        type: "doc",
        content: [
          { type: "paragraph", attrs: { blockId: "b-1" }, content: [{ type: "text", text: "cité" }] },
          { type: "paragraph", content: [{ type: "text", text: "pas cité" }] },
          { type: "paragraph", content: [{ type: "blockMention", attrs: { target: "b-1", pageId: "p" } }] },
        ],
      },
    });
  const badges = (e: Editor) => blockReferencesKey.getState(e.state)!.decorations.find();

  it("show after the blocks cited, and follow them as the page is edited", () => {
    const e = editor();
    setBlockReferenceCounts(e.view, { "b-1": 2, other: 1 });
    expect(badges(e)).toHaveLength(1);
    const at = badges(e)[0]!.from;
    e.commands.insertContentAt(0, { type: "paragraph", content: [{ type: "text", text: "avant" }] });
    expect(badges(e)[0]!.from).toBe(at + 7);
    e.destroy();
  });

  it("keep the reference's block id apart from a block's own id", () => {
    const e = editor();
    const json = e.getJSON();
    expect((json.content![2]!.content![0] as { attrs?: unknown }).attrs).toEqual({ target: "b-1", pageId: "p" });
    expect(e.getHTML()).toContain('data-block-ref="b-1"');
    e.destroy();
  });
});

describe("going to a citation of a block", () => {
  it("counts citations as the server does: references, and a link over several pieces once", () => {
    const href = "https://n.example/page/p#block-b-1";
    const link = (text: string, bold = false) => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }, ...(bold ? [{ type: "bold" }] : [])] });
    const e = new Editor({
      extensions: [StarterKit, BlockMention.configure({ live: false })],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "un " },
              { type: "blockMention", attrs: { target: "b-1", pageId: "p" } },
            ],
          },
          { type: "paragraph", content: [{ type: "text", text: "autre" }] },
          { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [link("deux "), link("fois", true)] }] }] },
          {
            type: "paragraph",
            content: [
              { type: "blockMention", attrs: { target: "b-2", pageId: "p" } },
              { type: "blockMention", attrs: { target: "b-1", pageId: "p" } },
            ],
          },
        ],
      },
    });
    const text = (pos: number | null) => (pos === null ? null : e.state.doc.nodeAt(pos)!.textContent);
    expect(text(citationAt(e.state.doc, "b-1", 0))).toBe("un ");
    expect(text(citationAt(e.state.doc, "b-1", 1))).toBe("deux fois");
    expect(citationAt(e.state.doc, "b-1", 2)).not.toBeNull();
    expect(citationAt(e.state.doc, "b-1", 3)).toBeNull();
    expect(citationAt(e.state.doc, "b-2", 0)).toBe(citationAt(e.state.doc, "b-1", 2));
    e.destroy();
  });
});
