/**
 * The file a link points at, when it is an attachment of this server (`/api/attachments/<id>`, pasted as a full URL
 * or written as a path). Null for anything else, the server's other paths included.
 */
export function attachmentIdOf(url: URL, origin = location.origin): string | null {
  if (url.origin !== origin) return null;
  const m = /^\/api\/attachments\/([0-9a-f-]{36})\/?$/i.exec(url.pathname);
  return m ? m[1].toLowerCase() : null;
}

/** Paths of the server that are not pages of the app: the page router must not take them. */
export const isServerPath = (url: URL, origin = location.origin) => url.origin === origin && /^\/api(\/|$)/.test(url.pathname);
