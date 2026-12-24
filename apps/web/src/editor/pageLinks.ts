import type { SearchResult } from "@nootion/shared";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A page's id in a link to it: "/page/<id>" in the app, "/p/<token>/<id>" in a public view. */
const PAGE_HREF = /\/(?:page|p\/[^/?#]+)\/([A-Za-z0-9_-]+)\/?(?:[?#]|$)/;

/**
 * The page a pasted link leads to. Links copied from an editor carry `data-page-link`; links copied from a page as
 * shown (or from a public view) are read from their address.
 */
export function pageIdFromElement(el: HTMLElement): string | null {
  const id = el.getAttribute("data-page-link");
  if (id) return id;
  return pageIdFromHref(el.getAttribute("href") ?? "");
}

/** The page an address leads to: "/page/<id>" in the app, "/p/<token>/<id>" in a public view; null for anything else. */
export function pageIdFromHref(href: string): string | null {
  return PAGE_HREF.exec(href)?.[1] ?? null;
}

/** The title kept with a pasted link: `data-title`, or its text without the icon shown before it. */
export function titleFromElement(el: HTMLElement): string {
  const title = el.getAttribute("data-title");
  if (title !== null) return title;
  const text = (el.textContent ?? "").trim();
  // "📄 Title", "🚀 Title": an icon then a space.
  return text.replace(/^[^\p{L}\p{N}\s]+\s+/u, "");
}

/** Every word typed appears in the title ("exampl a" finds "Example-A"); search also matches content, "@" only titles. */
export function titleMatches(title: string, query: string): boolean {
  const words = norm(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const t = norm(title);
  return words.every((w) => t.includes(w));
}

/** Database rows to offer after "@": found by title, not the page being edited nor pages already offered. */
export function mentionRows(results: SearchResult[], query: string, exclude: ReadonlySet<string>, max = 6): SearchResult[] {
  return results.filter((r) => r.kind === "row" && !r.file && !exclude.has(r.id) && titleMatches(r.title, query)).slice(0, max);
}
