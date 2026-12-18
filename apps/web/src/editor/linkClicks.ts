import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { openAttachmentLink } from "../lib/attachmentLinks";
import { attachmentIdOf, isServerPath } from "../lib/serverLinks";

/**
 * Opens text links when they are clicked in the editable editor (a contenteditable link does nothing on its own).
 * A link to a page of this site opens in the app; Ctrl/Cmd+click, or a link to another site, opens a new tab.
 * Alt+click or Shift+click places the cursor in the link instead, to edit its text.
 * A link to a file of this server (`/api/attachments/<id>`) opens it in the app, like its block would (PDF viewer,
 * image viewer, download), on locked pages too: it is not a page for the router, and a new tab would leave the app
 * (a PWA window with no history, the system browser without the session in the desktop app).
 */
export const LinkClicks = Extension.create<{ navigate: ((path: string) => void) | null }>({
  name: "linkClicks",
  addOptions() {
    return { navigate: null };
  },
  addProseMirrorPlugins() {
    const { navigate } = this.options;
    return [
      new Plugin({
        key: new PluginKey("linkClicks"),
        props: {
          handleDOMEvents: {
            // The click itself, not the mouseup ProseMirror calls handleClick on: on a locked page, the link's own
            // click (target="_blank") must be cancelled too.
            click: (view, event) => {
              const found = clickedLink(view.dom, event);
              if (!found?.attachment) return false;
              event.preventDefault();
              void openAttachmentLink(found.attachment, found.link.textContent?.trim() ?? "");
              return true;
            },
          },
          handleClick: (view, _pos, event) => {
            const found = clickedLink(view.dom, event);
            if (!found) return false;
            const { url } = found;
            // Opened by the click handler above; the cursor stays where it was.
            if (found.attachment) return true;
            // On a locked page, the other links keep their own behaviour (a new tab).
            if (!view.editable) return false;
            if (!/^(https?|mailto|tel):$/.test(url.protocol)) return false;
            event.preventDefault();
            // Only the app's pages go through the router: the server's own paths are not pages.
            if (navigate && url.origin === location.origin && !isServerPath(url) && !event.ctrlKey && !event.metaKey)
              navigate(url.pathname + url.search + url.hash);
            else window.open(url.href, "_blank", "noopener,noreferrer");
            return true;
          },
        },
      }),
    ];
  },
});

/**
 * The link of the editor that a plain left click landed on (not Alt/Shift, which edit its text), with the attachment it
 * points at, unless Ctrl/Cmd asks for a new tab.
 */
function clickedLink(root: HTMLElement, event: MouseEvent): { link: HTMLAnchorElement; url: URL; attachment: string | null } | null {
  if (event.button !== 0 || event.altKey || event.shiftKey) return null;
  const link = (event.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
  // Blocks drawn by their own components (page links, files, widgets...) handle their own links.
  if (!link || !root.contains(link) || link.closest('[contenteditable="false"]')) return null;
  let url: URL;
  try {
    url = new URL(link.href, location.href);
  } catch {
    return null;
  }
  return { link, url, attachment: event.ctrlKey || event.metaKey ? null : attachmentIdOf(url) };
}
