import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../src/markdown-in.js";
import { parseHtml } from "../src/html-in.js";
import { toMarkdown } from "../src/markdown.js";
import type { ProseMirrorNode } from "../src/collab.js";

const levels = (doc: ProseMirrorNode) => (doc.content ?? []).filter((n) => n.type === "heading").map((n) => n.attrs?.level);

describe("heading 4", () => {
  it("is kept when Markdown comes in, deeper headings becoming level 4", () => {
    expect(levels(parseMarkdown("# a\n\n#### b\n\n##### c\n\n###### d"))).toEqual([1, 4, 4, 4]);
  });

  it("is kept when HTML comes in (another tool's export, a Word document)", () => {
    expect(levels(parseHtml("<title>Page</title><h3>a</h3><h4>b</h4><h6>c</h6>").doc)).toEqual([3, 4, 4]);
  });

  it("exports to Markdown as ####", () => {
    const doc = { type: "doc", content: [{ type: "heading", attrs: { level: 4 }, content: [{ type: "text", text: "Détails" }] }] };
    expect(toMarkdown(doc, { file: () => null, page: () => null }).trim()).toBe("#### Détails");
  });
});
