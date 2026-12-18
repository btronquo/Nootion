import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { openAttachmentLink } from "../lib/attachmentLinks";
import { attachmentIdOf, isServerPath } from "../lib/serverLinks";
import { isTap, TAP_SLOP_PX, type Point } from "./tap";

type Found = { link: HTMLAnchorElement; url: URL; attachment: string | null };

/**
 * Opens text links when they are clicked in the editable editor (a contenteditable link does nothing on its own).
 * A link to a page of this site opens in the app; Ctrl/Cmd+click, or a link to another site, opens a new tab.
 * Alt+click or Shift+click places the cursor in the link instead, to edit its text.
 * On a touch screen, a tap on a link opens it the same way; a long press keeps the browser's own behaviour, which
 * puts the cursor in the link (or selects a word of it) to edit it. ProseMirror ignores the mouse events that
 * follow a touch, so the tap is read from the touch events themselves.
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
    // The link a single finger went down on, while the page can be edited.
    let touch: (Point & { link: HTMLAnchorElement }) | null = null;
    // When the last finger lifted: the mouse events a browser makes up after a touch are not clicks.
    let lastTouchEnd = 0;
    const fromTouch = (event: MouseEvent) => (event as PointerEvent).pointerType === "touch" || Date.now() - lastTouchEnd < 1000;
    return [
      new Plugin({
        key: new PluginKey("linkClicks"),
        props: {
          handleDOMEvents: {
            // The click itself, not the mouseup ProseMirror calls handleClick on: on a locked page, the link's own
            // click (target="_blank") must be cancelled too.
            click: (view, event) => {
              // On a locked page, a tap on a link to a file comes here.
              if (view.editable && fromTouch(event)) return false;
              const found = clickedLink(view.dom, event);
              if (!found?.attachment) return false;
              event.preventDefault();
              void openAttachmentLink(found.attachment, found.link.textContent?.trim() ?? "");
              return true;
            },
            touchstart: (view, event) => {
              touch = null;
              // A locked page follows its links natively; two fingers zoom.
              if (!view.editable || event.touches.length !== 1) return false;
              const t = event.touches[0];
              const link = linkAt(view.dom, event.target);
              if (link) touch = { link, x: t.clientX, y: t.clientY, time: Date.now() };
              return false;
            },
            touchmove: (_view, event) => {
              const t = event.touches[0];
              if (touch && (!t || Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > TAP_SLOP_PX)) touch = null;
              return false;
            },
            touchcancel: () => {
              touch = null;
              return false;
            },
            touchend: (view, event) => {
              const start = touch;
              touch = null;
              lastTouchEnd = Date.now();
              const t = event.changedTouches[0];
              if (!start || !t || !view.editable || event.touches.length > 0) return false;
              if (!isTap(start, { x: t.clientX, y: t.clientY, time: Date.now() })) return false;
              // Still on the same link where the finger lifts.
              const under = document.elementFromPoint(t.clientX, t.clientY);
              if (under && linkAt(view.dom, under) !== start.link) return false;
              const found = linkOf(start.link, false);
              if (!found || !followable(found)) return false;
              // No caret, no keyboard, and none of the mouse events or click a tap is followed by.
              event.preventDefault();
              follow(found, false, navigate);
              return true;
            },
          },
          handleClick: (view, _pos, event) => {
            // A long press keeps the cursor in the link, to edit it: a tap was opened on touchend already.
            if (fromTouch(event)) return false;
            const found = clickedLink(view.dom, event);
            if (!found) return false;
            // Opened by the click handler above; the cursor stays where it was.
            if (found.attachment) return true;
            // On a locked page, the other links keep their own behaviour (a new tab).
            if (!view.editable) return false;
            if (!followable(found)) return false;
            event.preventDefault();
            follow(found, event.ctrlKey || event.metaKey, navigate);
            return true;
          },
        },
      }),
    ];
  },
});

/** Whether the editor opens this link itself: not an address such as javascript: or data:. */
function followable(found: Found): boolean {
  return !!found.attachment || /^(https?|mailto|tel):$/.test(found.url.protocol);
}

/** Opens a link of the editable editor that is followable. */
function follow(found: Found, newTab: boolean, navigate: ((path: string) => void) | null) {
  const { url } = found;
  if (found.attachment) return void openAttachmentLink(found.attachment, found.link.textContent?.trim() ?? "");
  // Only the app's pages go through the router: the server's own paths are not pages.
  if (navigate && url.origin === location.origin && !isServerPath(url) && !newTab) navigate(url.pathname + url.search + url.hash);
  else window.open(url.href, "_blank", "noopener,noreferrer");
}

/** The text link of the editor an event landed in, if any. */
function linkAt(root: HTMLElement, target: EventTarget | null): HTMLAnchorElement | null {
  const link = (target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
  // Blocks drawn by their own components (page links, files, widgets...) handle their own links.
  if (!link || !root.contains(link) || link.closest('[contenteditable="false"]')) return null;
  return link;
}

/** A link with its address, and the attachment it points at unless a new tab is asked for. */
function linkOf(link: HTMLAnchorElement, newTab: boolean): Found | null {
  let url: URL;
  try {
    url = new URL(link.href, location.href);
  } catch {
    return null;
  }
  return { link, url, attachment: newTab ? null : attachmentIdOf(url) };
}

/**
 * The link of the editor that a plain left click landed on (not Alt/Shift, which edit its text), with the attachment it
 * points at, unless Ctrl/Cmd asks for a new tab.
 */
function clickedLink(root: HTMLElement, event: MouseEvent): Found | null {
  if (event.button !== 0 || event.altKey || event.shiftKey) return null;
  const link = linkAt(root, event.target);
  return link ? linkOf(link, event.ctrlKey || event.metaKey) : null;
}
