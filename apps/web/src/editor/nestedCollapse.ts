import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { NOT_AN_EDIT } from "./blockAttrs";
import { randomId } from "../lib/browser";

/**
 * Folding a parent (nestedBlock.ts): its children are hidden, its own block stays. As a toggle's, it is each reader's
 * own: folding doesn't change the page for the others. This device remembers it, by the parent's block id (the one links
 * use, made when folding by someone who can edit); a parent without one stays folded until the page is left.
 */

interface CollapseState {
  /** Folded parents, by block id: remembered on this device. */
  ids: ReadonlySet<string>;
  /** Folded parents without a block id (pages that can only be read), where they are. */
  loose: readonly number[];
  decorations: DecorationSet;
}

type Meta = { toggle: number };

export const collapseKey = new PluginKey<CollapseState>("nestedBlockCollapse");

const STORAGE_PREFIX = "nootion-collapsed-";

function load(pageId: string | null): Set<string> {
  if (!pageId) return new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(STORAGE_PREFIX + pageId) ?? "[]") as unknown;
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function save(pageId: string | null, ids: ReadonlySet<string>) {
  if (!pageId) return;
  try {
    if (ids.size) localStorage.setItem(STORAGE_PREFIX + pageId, JSON.stringify([...ids]));
    else localStorage.removeItem(STORAGE_PREFIX + pageId);
  } catch {
    // Storage full or blocked: folded until the page is left.
  }
}

/** Whether `pos` is in one of the children of the parent at `parentPos` (not in its own block). */
function inChildren(doc: Node, parentPos: number, pos: number): boolean {
  const parent = doc.nodeAt(parentPos);
  if (!parent?.firstChild) return false;
  const childrenStart = parentPos + 1 + parent.firstChild.nodeSize;
  return pos > childrenStart && pos < parentPos + parent.nodeSize;
}

/** The folded parents of the page, where they start. */
function foldedIn(doc: Node, type: string, ids: ReadonlySet<string>, loose: readonly number[]): number[] {
  const out: number[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock || node.isAtom) return false;
    if (node.type.name === type && node.childCount > 1 && ((node.attrs.blockId && ids.has(node.attrs.blockId as string)) || loose.includes(pos))) out.push(pos);
    return true;
  });
  return out;
}

function decorate(doc: Node, folded: number[]): DecorationSet {
  return DecorationSet.create(
    doc,
    folded.map((pos) => Decoration.node(pos, pos + doc.nodeAt(pos)!.nodeSize, { class: "is-collapsed" })),
  );
}

/** Whether the parent at `pos` is folded. */
export function isCollapsed(state: EditorState, pos: number): boolean {
  return !!collapseKey
    .getState(state)
    ?.decorations.find(pos, pos + 1, () => true)
    .some((d) => d.from === pos);
}

/**
 * Folds or unfolds the parent at `pos`. Someone who can edit gives it a block id first, if it has none, so that this
 * device remembers it (an id isn't an edit: nobody is shown as having changed the page).
 */
export function toggleCollapse(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.childCount < 2) return;
  const tr = view.state.tr.setMeta(collapseKey, { toggle: pos } satisfies Meta).setMeta("addToHistory", false);
  if (view.editable && "blockId" in node.attrs && !node.attrs.blockId) {
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, blockId: randomId() }).setMeta(NOT_AN_EDIT, true);
  }
  // The caret in a child about to be hidden: to the end of the parent's own block.
  const sel = view.state.selection;
  if (!isCollapsed(view.state, pos) && inChildren(view.state.doc, pos, sel.head)) {
    const $end = tr.doc.resolve(pos + node.firstChild!.nodeSize);
    tr.setSelection(TextSelection.near($end, -1));
  }
  view.dispatch(tr);
}

export function collapsePlugin(type: string, pageId: string | null): Plugin<CollapseState> {
  return new Plugin<CollapseState>({
    key: collapseKey,
    state: {
      init: (_, state) => {
        const ids = load(pageId);
        return { ids, loose: [], decorations: decorate(state.doc, foldedIn(state.doc, type, ids, [])) };
      },
      apply(tr: Transaction, value, _old, state) {
        const meta = tr.getMeta(collapseKey) as Meta | undefined;
        if (!tr.docChanged && !meta && !tr.selectionSet) return value;
        let ids = value.ids;
        let loose = tr.docChanged
          ? value.loose
              .map((p) => tr.mapping.mapResult(p, 1))
              .filter((r) => !r.deleted)
              .map((r) => r.pos)
          : value.loose;
        if (meta) {
          const pos = tr.mapping.map(meta.toggle);
          const node = state.doc.nodeAt(pos);
          const id = node?.attrs.blockId as string | null | undefined;
          const folded = foldedIn(state.doc, type, ids, loose).includes(pos);
          if (id) {
            const next = new Set(ids);
            if (folded) next.delete(id);
            else next.add(id);
            ids = next;
            loose = loose.filter((p) => p !== pos);
          } else if (folded) loose = loose.filter((p) => p !== pos);
          else loose = [...loose, pos];
        }
        let folded = foldedIn(state.doc, type, ids, loose);
        // The caret went into a hidden child (a link to it, Tab under a folded parent, the arrows): it unfolds.
        const opened = folded.filter((pos) => inChildren(state.doc, pos, state.selection.head));
        if (opened.length && tr.selectionSet) {
          const gone = new Set(opened.map((pos) => state.doc.nodeAt(pos)?.attrs.blockId as string | undefined).filter(Boolean));
          if (gone.size) ids = new Set([...ids].filter((id) => !gone.has(id)));
          loose = loose.filter((p) => !opened.includes(p));
          folded = folded.filter((p) => !opened.includes(p));
        }
        return { ids, loose, decorations: decorate(state.doc, folded) };
      },
    },
    props: {
      decorations: (state) => collapseKey.getState(state)?.decorations ?? null,
    },
    view: () => ({
      update(view, prev) {
        const now = collapseKey.getState(view.state)?.ids;
        if (now && now !== collapseKey.getState(prev)?.ids) save(pageId, now);
      },
    }),
  });
}
