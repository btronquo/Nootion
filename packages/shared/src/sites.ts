import { z } from "zod";
import { hexColorSchema } from "./themes.js";

// Mini-sites: a page with a public link, and its subpages, published as a small website (documentation, public
// wiki, portfolio): a header with the site's name and a search box, the pages on the side, the site's own colour,
// a title and an image for previews where the address is shared, and optionally a domain of its own.

export const SITE_TITLE_MAX = 80;
export const SITE_DESCRIPTION_MAX = 300;
export const SITE_DOMAIN_MAX = 253;
/** Results a site's search box shows at most. */
export const SITE_SEARCH_LIMIT = 20;

/** A host name such as docs.example.org: two labels at least, letters, digits and hyphens, no port. */
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** Normalises what was typed in the domain field: lower case, no scheme, no path, no trailing dot. Null if empty. */
export function normalizeSiteDomain(input: string): string | null {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
  return s || null;
}

export const isSiteDomain = (s: string) => DOMAIN.test(s);

/**
 * Changes the mini-site of a page's public link. Left out, a field keeps its value; null (or an empty text) goes back
 * to the default: the page's title, no description, the page's cover, the server's blue, no domain of its own.
 */
export const publicSiteInput = z.object({
  enabled: z.boolean().optional(),
  title: z.string().trim().max(SITE_TITLE_MAX).nullable().optional(),
  description: z.string().trim().max(SITE_DESCRIPTION_MAX).nullable().optional(),
  /** An attachment of the published page (uploaded with the usual attachment route). */
  imageId: z.uuid().nullable().optional(),
  accent: hexColorSchema.nullable().optional(),
  /** Checked by the server with normalizeSiteDomain and isSiteDomain, to say what is wrong in words. */
  domain: z
    .string()
    .max(SITE_DOMAIN_MAX + 20)
    .nullable()
    .optional(),
});
export type PublicSiteInput = z.infer<typeof publicSiteInput>;

/** The mini-site of a public link, as its owner sees it. */
export interface PublicSiteInfo {
  enabled: boolean;
  title: string | null;
  description: string | null;
  imageId: string | null;
  /** The image previews show (the chosen one, or the page's cover), or null. */
  imageUrl: string | null;
  accent: string | null;
  domain: string | null;
  /** The site's address: its domain when it has one, the public link otherwise. */
  url: string;
}

/** What the owner's share dialog needs to know of the server's choices. */
export interface PublicSitePolicy {
  /** Administrators allow mini-sites. */
  sites: boolean;
  /** Administrators allow domains of their own. */
  domains: boolean;
}

/** What visitors get of a mini-site, with the list of its pages. */
export interface PublicSiteView {
  title: string;
  description: string | null;
  accent: string | null;
  /** Set when the site is served on a domain of its own: its pages are then at /<page id>. */
  domain: string | null;
  /** The server's name and logo, shown in the site's header. */
  brand: { name: string; logoUrl: string | null };
}

export interface PublicSiteSearchResult {
  id: string;
  title: string;
  icon: string | null;
  kind: string;
  /** An extract around the words found, with \u0001 and \u0002 around each of them. */
  snippet: string;
}

/** A mini-site, as administrators see it in their list. */
export interface AdminSite {
  pageId: string;
  title: string;
  icon: string | null;
  url: string;
  domain: string | null;
  hasPassword: boolean;
  expired: boolean;
}
