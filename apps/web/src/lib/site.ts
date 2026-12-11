// Mini-sites on a domain of their own: the server writes the site's link in the page (a meta tag), and the site's
// pages are then at "/<page id>" instead of "/p/<token>/<page id>".

function fromPage(): string | null {
  const content = document.querySelector<HTMLMetaElement>('meta[name="nootion-site"]')?.content;
  if (!content) return null;
  try {
    const site = JSON.parse(content) as { token?: unknown };
    return typeof site.token === "string" ? site.token : null;
  } catch {
    return null;
  }
}

const domainToken = fromPage();

/** The token of the site this domain serves, or null on the server's own address. */
export const domainSiteToken = () => domainToken;

/** The address of a published page (or of the link's first page, without an id). */
export function publicPath(token: string, pageId?: string | null): string {
  if (token === domainToken) return pageId ? `/${pageId}` : "/";
  return pageId ? `/p/${token}/${pageId}` : `/p/${token}`;
}
