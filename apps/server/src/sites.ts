import { eq } from "drizzle-orm";
import type { PublicSiteInfo, PublicSiteView } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { pages, publicLinks } from "./db/schema.js";
import { getBranding } from "./branding.js";
import { isTrashed, getChain } from "./permissions.js";
import { isExpired } from "./public-access.js";
import { getInstanceSettings } from "./settings.js";

/**
 * Mini-sites: a public link published as a small website (see packages/shared/src/sites.ts).
 *
 * The site lives on its public link: the same token, the same password and end date, the same pages. Being a site
 * adds a header, a search box, the site's colour, a title and an image for previews, and maybe a domain of its own:
 * a request whose host is that domain gets the site at "/" (its pages at "/<page id>"), whatever its path.
 */

type Link = typeof publicLinks.$inferSelect;

/** The link is shown as a site: it asks to be one and administrators allow sites. */
export const isSite = (db: Db, link: Link) => link.site && getInstanceSettings(db).publicSites;

/** The link's own domain, when administrators allow them. */
export function activeDomain(db: Db, link: Link): string | null {
  const s = getInstanceSettings(db);
  return link.site && s.publicSites && s.siteDomains ? link.siteDomain : null;
}

/** The address of a site on its own domain: same scheme as the server's own address. */
export const domainUrl = (appUrl: string, domain: string) => `${appUrl.startsWith("https://") ? "https" : "http"}://${domain}`;

const attachmentPath = (token: string, id: string) => `/api/public/${token}/attachments/${id}`;

/** The image previews show: the chosen one, or the page's cover when it is an uploaded file or a web image. */
export function siteImagePath(link: Link, cover: string | null): string | null {
  if (link.siteImage) return attachmentPath(link.token, link.siteImage);
  if (!cover) return null;
  const m = /^\/api\/attachments\/([0-9a-f-]{36})/.exec(cover);
  if (m) return attachmentPath(link.token, m[1]!);
  return /^https?:\/\//.test(cover) ? cover : null;
}

export function siteInfo(db: Db, appUrl: string, link: Link): PublicSiteInfo {
  const page = db.select({ cover: pages.cover }).from(pages).where(eq(pages.id, link.pageId)).get();
  const domain = activeDomain(db, link);
  return {
    enabled: link.site,
    title: link.siteTitle,
    description: link.siteDescription,
    imageId: link.siteImage,
    imageUrl: link.site ? siteImagePath(link, page?.cover ?? null) : null,
    accent: link.siteAccent,
    domain: link.siteDomain,
    url: domain ? domainUrl(appUrl, domain) : `${appUrl}/p/${link.token}`,
  };
}

/** What visitors get of a site, or null when the link is a plain public page. */
export function siteView(db: Db, link: Link, rootTitle: string): PublicSiteView | null {
  if (!isSite(db, link)) return null;
  const brand = getBranding(db);
  return {
    title: link.siteTitle || rootTitle,
    description: link.siteDescription,
    accent: link.siteAccent,
    domain: activeDomain(db, link),
    brand: { name: brand.name, logoUrl: brand.logoUrl },
  };
}

/** The site served on this host, if a site has it as its own domain and is still published. */
export function siteForHost(db: Db, host: string | undefined): Link | null {
  const domain = host?.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (!domain) return null;
  const link = db.select().from(publicLinks).where(eq(publicLinks.siteDomain, domain)).get();
  if (!link || !activeDomain(db, link) || isTrashed(getChain(db, link.pageId))) return null;
  return link;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The tags that make a shared address show a card (title, description, image) in chats and social networks, and the
 * browser tab's title. Nothing is said of a page behind a password or past its end date, beyond the site's name.
 */
export function previewTags(db: Db, link: Link, origin: string, pageId: string | null): { title: string; tags: string } | null {
  const root = db.select({ title: pages.title, cover: pages.cover }).from(pages).where(eq(pages.id, link.pageId)).get();
  if (!root || isTrashed(getChain(db, link.pageId))) return null;
  const site = isSite(db, link);
  const siteTitle = (site && link.siteTitle) || root.title || "";
  const open = !link.passwordHash && !isExpired(link);
  let title = siteTitle;
  if (open && pageId && pageId !== link.pageId) {
    const page = db.select({ title: pages.title, parentId: pages.parentId }).from(pages).where(eq(pages.id, pageId)).get();
    // Only pages below the link's page; the client checks the rest of the scope.
    const inside = page && getChain(db, pageId).some((c) => c.id === link.pageId);
    if (inside && page.title) title = `${page.title} · ${siteTitle}`;
  }
  if (!title) return null;
  const tags = [`<meta property="og:title" content="${escapeHtml(title)}" />`, `<meta property="og:type" content="website" />`];
  if (site) tags.push(`<meta property="og:site_name" content="${escapeHtml(siteTitle)}" />`);
  if (open && site && link.siteDescription) {
    tags.push(`<meta name="description" content="${escapeHtml(link.siteDescription)}" />`);
    tags.push(`<meta property="og:description" content="${escapeHtml(link.siteDescription)}" />`);
  }
  const image = open && site ? siteImagePath(link, root.cover) : null;
  if (image) {
    const url = image.startsWith("/") ? `${origin}${image}` : image;
    tags.push(`<meta property="og:image" content="${escapeHtml(url)}" />`, `<meta name="twitter:card" content="summary_large_image" />`);
  } else tags.push(`<meta name="twitter:card" content="summary" />`);
  return { title, tags: tags.join("\n    ") };
}

/** The page of the web app, ready for a public link or a site: its title and preview tags, and the site of a domain. */
export function sitePageHtml(html: string, preview: { title: string; tags: string } | null, domainSite: { token: string } | null): string {
  let out = html;
  if (preview) {
    out = out.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(preview.title)}</title>`);
    out = out.replace("</head>", `  ${preview.tags}\n  </head>`);
  }
  if (domainSite) out = out.replace("</head>", `  <meta name="nootion-site" content="${escapeHtml(JSON.stringify(domainSite))}" />\n  </head>`);
  return out;
}
