import { describe, expect, it } from "vitest";
import { isEmojiIcon, libraryIconName } from "@nootion/shared";
import { toMarkdown } from "../src/markdown.js";

const links = { file: () => null, page: () => null };
const callout = (emoji: string) => ({
  type: "doc",
  content: [{ type: "callout", attrs: { emoji }, content: [{ type: "paragraph", content: [{ type: "text", text: "Note" }] }] }],
});

describe("callout icons", () => {
  it("tells emojis, uploaded images and built-in icons apart", () => {
    expect(isEmojiIcon("🔥")).toBe(true);
    expect(isEmojiIcon("icon:abc")).toBe(false);
    expect(isEmojiIcon("lucide:star")).toBe(false);
    expect(isEmojiIcon("")).toBe(false);
    expect(libraryIconName("lucide:circle-check")).toBe("circle-check");
    // Only names the library can have: nothing else goes into the page's CSS.
    expect(libraryIconName('lucide:x"]{}')).toBeNull();
    expect(libraryIconName("🔥")).toBeNull();
  });

  it("exports an image or a built-in icon as the default emoji, so the callout stays one", () => {
    expect(toMarkdown(callout("🔥") as never, links).trim()).toBe("> 🔥 Note");
    expect(toMarkdown(callout("icon:abc") as never, links).trim()).toBe("> 💡 Note");
    expect(toMarkdown(callout("lucide:star") as never, links).trim()).toBe("> 💡 Note");
    expect(toMarkdown(callout("") as never, links).trim()).toBe("> Note");
  });
});
