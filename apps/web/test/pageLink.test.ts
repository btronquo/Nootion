import { describe, expect, it } from "vitest";
import type { SearchResult } from "@nootion/shared";
import { mentionRows, pageIdFromElement, titleFromElement, titleMatches } from "../src/editor/pageLinks";

/** Just enough of an element for the parsing of a pasted link. */
const el = (attrs: Record<string, string>, text = "") => ({ getAttribute: (n: string) => attrs[n] ?? null, textContent: text }) as unknown as HTMLElement;

const row = (id: string, title: string, extra: Partial<SearchResult> = {}): SearchResult => ({
  id,
  title,
  icon: null,
  kind: "row",
  path: ["Projects"],
  snippet: "",
  ...extra,
});

describe("pasting a link to a page or a database row", () => {
  it("keeps the page it leads to, from a copy in the editor", () => {
    const copied = el({ "data-page-link": "row-1", "data-title": "Example-A", href: "/page/row-1" }, "📄 Example-A");
    expect(pageIdFromElement(copied)).toBe("row-1");
    expect(titleFromElement(copied)).toBe("Example-A");
  });

  it("reads the address of a link copied from a page as shown, or from a public view", () => {
    expect(pageIdFromElement(el({ href: "/page/2f0c9a4e-1b7d-4c55-9a51-0d3f0e8a7b11" }))).toBe("2f0c9a4e-1b7d-4c55-9a51-0d3f0e8a7b11");
    expect(pageIdFromElement(el({ href: "https://notes.example.org/page/abc-123?view=1" }))).toBe("abc-123");
    expect(pageIdFromElement(el({ href: "/p/tok3n/abc-123" }))).toBe("abc-123");
    expect(pageIdFromElement(el({ href: "/page/abc/history" }))).toBeNull();
    expect(pageIdFromElement(el({ "data-page-link": "" }))).toBeNull();
  });

  it("takes the title from the text without the icon before it", () => {
    expect(titleFromElement(el({}, "📄 Example-A"))).toBe("Example-A");
    expect(titleFromElement(el({}, "🚀 Launch plan"))).toBe("Launch plan");
    expect(titleFromElement(el({}, "Plain title"))).toBe("Plain title");
  });
});

describe("database rows offered after @", () => {
  it("are found by the words of their title, accents and case aside", () => {
    expect(titleMatches("Example-A", "Exampl")).toBe(true);
    expect(titleMatches("Example-A", "exampl a")).toBe(true);
    expect(titleMatches("Réunion d'équipe", "reunion equipe")).toBe(true);
    expect(titleMatches("Example-A", "other")).toBe(false);
  });

  it("leave out matches in content only, the page being edited and pages already offered", () => {
    const results = [
      row("r1", "Example-A"),
      row("r2", "Notes", { snippet: "an \u0001example\u0002" }),
      row("current", "Example-B"),
      row("listed", "Example-C"),
      { ...row("p1", "Example page"), kind: "page" as const },
      row("f1", "Example-D", { file: { id: "a1", name: "example.pdf" } }),
    ];
    expect(mentionRows(results, "exampl", new Set(["current", "listed"])).map((r) => r.id)).toEqual(["r1"]);
  });
});
