/**
 * Version of the page content's format: the kinds of blocks a page can hold.
 *
 * The live editor (y-prosemirror) deletes from the shared page any block it doesn't know, and that deletion reaches
 * everyone. So an app older than the server, still open when the server was updated, must not edit the pages: it
 * would delete the blocks added since its version. The app sends this number when it connects (live editing, sync of
 * the desktop app) and the server refuses an older one, which then asks to reload.
 *
 * Raise it whenever a new kind of block (or a new block inside another one) is added to the editor.
 *
 * 1: before it was sent (6.2.0 and older).
 * 2: nested blocks (blocks indented under a block of text).
 * 3: references to blocks (blockMention).
 */
export const CONTENT_VERSION = 3;

/** Close code of a live-editing connection refused because the app is older than the server. */
export const OUTDATED_APP_CLOSE_CODE = 4426;

/** Header with the content version, sent by the desktop app's sync and answered by the server. */
export const CONTENT_VERSION_HEADER = "x-nootion-content-version";

/** The content version a request or a connection says it has (1 when it says none: apps before the number existed). */
export function contentVersionOf(value: unknown): number {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}
