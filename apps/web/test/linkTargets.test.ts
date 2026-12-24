import { describe, expect, it } from "vitest";
import { linkTarget, typedLinkAddress } from "../src/editor/linkTargets";

const ORIGIN = "https://notes.example.org";

describe("where a link leads, shown on hover", () => {
  it("names the page of a link to a page", () => {
    expect(linkTarget({ href: "/page/abc-123", pageId: "abc-123" }, ORIGIN)).toEqual({ kind: "page", pageId: "abc-123", href: `${ORIGIN}/page/abc-123` });
  });

  it("names the page of a text link to a page of this site, with its block", () => {
    expect(linkTarget({ href: "/page/abc-123#block-9" }, ORIGIN)).toEqual({ kind: "page", pageId: "abc-123", href: `${ORIGIN}/page/abc-123#block-9` });
  });

  it("shows other addresses readable", () => {
    expect(linkTarget({ href: "https://fr.wikipedia.org/wiki/Mythologie_%C3%A9gyptienne" }, ORIGIN)).toEqual({
      kind: "web",
      href: "https://fr.wikipedia.org/wiki/Mythologie_%C3%A9gyptienne",
      label: "https://fr.wikipedia.org/wiki/Mythologie_égyptienne",
    });
    expect(linkTarget({ href: "https://other.example.com/page/abc-123" }, ORIGIN)?.kind).toBe("web");
    expect(linkTarget({ href: "mailto:team@example.org" }, ORIGIN)).toMatchObject({ kind: "web", label: "mailto:team@example.org" });
  });

  it("has nothing to show without an address", () => {
    expect(linkTarget({ href: null }, ORIGIN)).toBeNull();
    expect(linkTarget({ href: "http://[" }, ORIGIN)).toBeNull();
  });
});

describe("an address typed for a link", () => {
  it("gets https:// when it has no scheme, and is empty to remove the link", () => {
    expect(typedLinkAddress(" example.org/a ")).toBe("https://example.org/a");
    expect(typedLinkAddress("mailto:a@example.org")).toBe("mailto:a@example.org");
    expect(typedLinkAddress("http://example.org")).toBe("http://example.org");
    expect(typedLinkAddress("  ")).toBe("");
  });
});
