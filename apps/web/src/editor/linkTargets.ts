import { pageIdFromHref } from "./pageLinks";

/** Where a link of a page leads, as its preview on hover tells it. */
export type LinkTarget = { kind: "page"; pageId: string; href: string } | { kind: "web"; href: string; label: string };

/**
 * Where a link leads: a page of this workspace (a link to a page, or a text link to "/page/<id>" of this site), or
 * any other address, shown readable ("é" rather than "%C3%A9"). Null for an address that can't be read.
 */
export function linkTarget(link: { href: string | null; pageId?: string | null }, origin: string): LinkTarget | null {
  if (link.pageId) return { kind: "page", pageId: link.pageId, href: `${origin}/page/${link.pageId}` };
  if (!link.href) return null;
  let url: URL;
  try {
    url = new URL(link.href, origin);
  } catch {
    return null;
  }
  const pageId = url.origin === origin ? pageIdFromHref(url.pathname) : null;
  if (pageId) return { kind: "page", pageId, href: url.href };
  let label = url.href;
  try {
    label = decodeURI(url.href);
  } catch {
    // Kept encoded.
  }
  return { kind: "web", href: url.href, label };
}

/** The address typed to edit a link: a bare "example.org" becomes "https://example.org"; empty removes the link. */
export function typedLinkAddress(typed: string): string {
  const url = typed.trim();
  if (!url) return "";
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}
