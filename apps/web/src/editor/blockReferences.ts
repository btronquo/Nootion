import { Extension, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { t } from "@nootion/shared";
import { BlockMentionView } from "./BlockMentionView";
import { copyRich } from "../lib/browser";

/**
 * References to blocks: a link to a block ("Copy link" in its menu) pasted on its own becomes a short preview of the
 * block's text, kept up to date, that leads to it (it follows the block when it moves to another page). Only the
 * block's id and the page it was in are stored: what it shows is read from the server, for those who can read it.
 * Text selected when pasting becomes a link, as with any address.
 */

/** A link to a block of this site: "<origin>/page/<page>#block-<block>". */
export function blockLinkOf(text: string, origin: string): { pageId: string; blockId: string } | null {
  const url = text.trim();
  if (!url || /\s/.test(url) || !url.startsWith(`${origin}/`)) return null;
  const m = /^\/page\/([\w-]+)\/?#block-([\w-]+)$/.exec(url.slice(origin.length));
  return m ? { pageId: m[1]!, blockId: m[2]! } : null;
}

/** Copies a reference to the block: pasted in a page, a reference (even over selected text); elsewhere, its link. */
export function copyBlockReference(pageId: string, blockId: string): Promise<boolean> {
  const url = `${window.location.origin}/page/${pageId}#block-${blockId}`;
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return copyRich(url, `<a data-block-ref="${esc(blockId)}" data-page="${esc(pageId)}" href="${esc(url)}">${esc(url)}</a>`);
}

export const BlockMention = Node.create<{ live: boolean; hrefFor: (pageId: string) => string }>({
  name: "blockMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { live: true, hrefFor: (id: string) => `/page/${id}` };
  },
  addAttributes() {
    return {
      // The block's id ("blockId" is a block's own id, for links to it: not this one's).
      target: { default: null, parseHTML: (el) => el.getAttribute("data-block-ref") || null },
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page") || null },
    };
  },
  parseHTML() {
    // Ahead of the link mark, as page links are.
    return [{ tag: "[data-block-ref]", priority: 60 }];
  },
  renderHTML({ node }) {
    const { target: blockId, pageId } = node.attrs as { target: string | null; pageId: string | null };
    // Public views and copies: nothing of the block, a link to it where there is one.
    const href = pageId && blockId ? `${this.options.hrefFor(pageId)}#block-${blockId}` : undefined;
    return [href ? "a" : "span", { "data-block-ref": blockId ?? "", "data-page": pageId ?? "", class: "block-mention", href }, `↗ ${t("blockRef.label")}`];
  },
  renderText() {
    return `↗ ${t("blockRef.label")}`;
  },
  addNodeView() {
    return this.options.live ? ReactNodeViewRenderer(BlockMentionView, { as: "span" }) : null;
  },
  addProseMirrorPlugins() {
    if (!this.options.live) return [];
    const type = this.type;
    return [
      new Plugin({
        key: new PluginKey("blockMentionPaste"),
        props: {
          handlePaste(view, event) {
            if (!view.editable || event.clipboardData?.files.length) return false;
            // Over selected text, a link to a block links the text; a reference copied as one stays one.
            const copiedAsReference = /data-block-ref=/.test(event.clipboardData?.getData("text/html") ?? "");
            if (!view.state.selection.empty && !copiedAsReference) return false;
            const link = blockLinkOf(event.clipboardData?.getData("text/plain") ?? "", window.location.origin);
            if (!link) return false;
            const tr = view.state.tr.replaceSelectionWith(type.create({ target: link.blockId, pageId: link.pageId }), false).insertText(" ");
            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});

interface BlockReferenceStorage {
  /** Lists the pages that cite the block, from its count. */
  open: ((blockId: string, anchor: HTMLElement) => void) | null;
}

declare module "@tiptap/core" {
  interface Storage {
    blockReferenceBadges: BlockReferenceStorage;
  }
}

/** How many pages cite each block of the page (set by the page once the server says: see BlockReferenceBadges). */
export const blockReferencesKey = new PluginKey<{ counts: Record<string, number>; decorations: DecorationSet }>("blockReferences");

/** The blocks of text where a block's badge goes: at the end of its text (the first line of a list item, a callout…). */
function badgeAt(node: PMNode, pos: number): { pos: number; inline: boolean } {
  if (node.isTextblock) return { pos: pos + node.nodeSize - 1, inline: true };
  const first = node.firstChild;
  if (first?.isTextblock) return { pos: pos + 1 + first.nodeSize - 1, inline: true };
  return { pos, inline: false };
}

function badges(state: EditorState, counts: Record<string, number>, open: (blockId: string, anchor: HTMLElement) => void): DecorationSet {
  if (!Object.keys(counts).length) return DecorationSet.empty;
  const decos: Decoration[] = [];
  state.doc.descendants((node, pos) => {
    const id = node.attrs.blockId as string | null | undefined;
    const count = id ? counts[id] : 0;
    if (!id || !count) return true;
    const at = badgeAt(node, pos);
    decos.push(
      Decoration.widget(
        at.pos,
        () => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = `block-refs-badge${at.inline ? "" : " block-refs-badge-block"}`;
          button.contentEditable = "false";
          button.dataset.blockRefs = id;
          button.title = t("blockRef.citations", { count });
          button.setAttribute("aria-label", t("blockRef.citations", { count }));
          button.textContent = `↩ ${count}`;
          button.addEventListener("mousedown", (e) => e.preventDefault());
          button.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            open(id, button);
          });
          if (at.inline) return button;
          const wrap = document.createElement("div");
          wrap.className = "block-refs-float";
          wrap.appendChild(button);
          return wrap;
        },
        { side: at.inline ? 1 : -1, key: `refs-${id}-${count}`, ignoreSelection: true },
      ),
    );
    return true;
  });
  return DecorationSet.create(state.doc, decos);
}

/**
 * A small count after the blocks of the page cited elsewhere: a click lists the pages that cite them. Nothing shows on
 * the other blocks. The counts come from the server (PageEditor), and follow the blocks as the page is edited.
 */
export const BlockReferenceBadges = Extension.create<object, BlockReferenceStorage>({
  name: "blockReferenceBadges",
  addStorage() {
    return { open: null };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    const open = (id: string, anchor: HTMLElement) => storage.open?.(id, anchor);
    return [
      new Plugin({
        key: blockReferencesKey,
        state: {
          init: () => ({ counts: {}, decorations: DecorationSet.empty }),
          apply(tr, value, _old, state) {
            const counts = tr.getMeta(blockReferencesKey) as Record<string, number> | undefined;
            if (counts) return { counts, decorations: badges(state, counts, open) };
            if (!tr.docChanged || !Object.keys(value.counts).length) return value;
            return { counts: value.counts, decorations: badges(state, value.counts, open) };
          },
        },
        props: { decorations: (state) => blockReferencesKey.getState(state)?.decorations },
      }),
    ];
  },
});

/** Shows the counts of the page's blocks cited elsewhere. */
export function setBlockReferenceCounts(view: EditorView, counts: Record<string, number>) {
  view.dispatch(view.state.tr.setMeta(blockReferencesKey, counts).setMeta("addToHistory", false));
}

const LINKED_BLOCK = /#block-([\w-]+)$/;

/**
 * Where the `rank`-th citation of a block is in the page (0 for the first): the position of the block of text holding
 * it. Citations are counted as the server counts them (citationsIn): references, and links to the block, a link over
 * several pieces of text counting once.
 */
export function citationAt(doc: PMNode, target: string, rank: number): number | null {
  let seen = 0;
  let found: number | null = null;
  const walk = (node: PMNode, nodePos: number) => {
    let previousLink: string | null = null;
    node.forEach((child, offset) => {
      if (found !== null) return;
      const pos = nodePos + 1 + offset;
      const isRef = child.type.name === "blockMention";
      if (isRef && child.attrs.target === target && seen++ === rank) found = nodePos;
      let link: string | null = null;
      for (const m of child.marks) {
        const id = m.type.name === "link" && typeof m.attrs.href === "string" ? LINKED_BLOCK.exec(m.attrs.href)?.[1] : undefined;
        if (id) link = id;
      }
      if (found === null && link && link !== previousLink && link === target && seen++ === rank) found = nodePos;
      previousLink = child.isText ? link : null;
      if (found === null && !child.isText && !isRef) walk(child, pos);
    });
  };
  walk(doc, -1);
  return found !== null && found >= 0 ? found : null;
}

/**
 * A citation to go to in a synced block of the page ("#cite-<block>-<rank>~<synced>"): the synced block's own editor
 * goes to it once its content is in (see goToPendingCitation).
 */
const pendingCitations = new Map<string, { target: string; rank: number; at: number }>();
export const CITE_IN_SYNCED = "nt-cite-in-synced";

export function citeInSynced(synced: string, target: string, rank: number) {
  pendingCitations.set(synced, { target, rank, at: Date.now() });
  window.dispatchEvent(new CustomEvent(CITE_IN_SYNCED, { detail: synced }));
}

/** The citation asked for in this synced block, if any (for a few seconds): its position in `doc`, once there. */
export function pendingCitationIn(synced: string, doc: PMNode): number | null {
  const p = pendingCitations.get(synced);
  if (!p) return null;
  if (Date.now() - p.at > 15_000) {
    pendingCitations.delete(synced);
    return null;
  }
  const pos = citationAt(doc, p.target, p.rank);
  if (pos !== null) pendingCitations.delete(synced);
  return pos;
}
