import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { prosemirrorToText, setProsemirrorJSON, yDocToProsemirrorJSON, type ProseMirrorNode } from "../src/collab.js";
import { toMarkdown } from "../src/markdown.js";

// Blocks under a block of text (the editor's nestedBlock): the parent first, its children after it.
const p = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc: ProseMirrorNode = {
  type: "doc",
  content: [
    {
      type: "nestedBlock",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Moteur" }] },
        p("Bielle"),
        { type: "nestedBlock", content: [p("Piston"), p("Segment")] },
      ],
    },
    p("Fin"),
  ],
};

describe("nested blocks on the server", () => {
  it("are kept as they are by live editing", () => {
    const y = new Y.Doc();
    setProsemirrorJSON(y, doc);
    expect(yDocToProsemirrorJSON(y)).toEqual(doc);
  });

  it("are found by search, each block its own words", () => {
    expect(prosemirrorToText(doc).split("\n")).toEqual(["Moteur", "Bielle", "Piston", "Segment", "Fin"]);
  });

  it("are exported to Markdown one after the other", () => {
    expect(toMarkdown(doc, { file: () => "", page: () => null })).toBe("## Moteur\n\nBielle\n\nPiston\n\nSegment\n\nFin");
  });
});
