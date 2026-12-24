import { Extension, Node as TiptapNode, mergeAttributes } from "@tiptap/core";
import { Fragment, NodeRange, type Node, type NodeType, type ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import { t } from "@nootion/shared";
import { blockRange } from "./blockSelection";
import { collapsePlugin, isCollapsed, toggleCollapse } from "./nestedCollapse";

/**
 * Blocks indented under a block of text, as in Notion: Tab puts a block under the one above it, Shift+Tab takes it back
 * out. The parent and its children are one block (`nestedBlock`): its first block is the parent, drawn as usual, the
 * others are its children, drawn indented under it. So moving, copying or deleting the parent takes its children along,
 * and turning the parent into another kind of block (a heading, a list, code) keeps them under it.
 *
 * Its content is any blocks (`block+`), never stricter: content that doesn't fit the schema is deleted from the page by
 * the live editor, and two people editing at once can leave a nested block with its parent alone (it then becomes that
 * block again, below). It is isolating: commands that lift a block out of what holds it (turning a block into another
 * kind does) stop at it, so a child stays a child.
 *
 * A parent can be folded, its children hidden, with the arrow left of it or Ctrl+Enter (nestedCollapse.ts).
 */
export const NESTED = "nestedBlock";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    nestedBlock: {
      /** Puts the selected blocks under the block above them. */
      indentBlock: () => ReturnType;
      /** Takes the selected blocks out of the block they are under. */
      outdentBlock: () => ReturnType;
    };
  }
}

/** Blocks whose first line stands for the whole block, for Tab and Shift+Tab: a parent, a quote, a callout. */
const HEADED = new Set([NESTED, "blockquote", "callout"]);
/** Where Tab and Shift+Tab already mean something else: lists (their own indentation) and tables (next cell). */
const NOT_HERE = new Set(["listItem", "taskItem", "tableCell", "tableHeader"]);
/** Containers that only take items (lists): their items move with the list's own commands. */
const ITEM_LISTS = new Set(["bulletList", "orderedList", "taskList"]);

type Dispatch = ((tr: Transaction) => void) | undefined;

/**
 * Depth of the block that Tab moves when the caret is at `$pos`: the block of text itself, or what it stands for (the
 * toggle of its title, the parent, quote or callout it is the first line of). Null where Tab isn't ours.
 */
export function unitDepth($pos: ResolvedPos): number | null {
  let d = $pos.depth;
  if (d === 0 || !$pos.parent.isTextblock) return null;
  const holder = $pos.node(d - 1).type.name;
  if (NOT_HERE.has(holder)) return null;
  if (holder === "detailsSummary") d -= 2;
  while (d > 1 && HEADED.has($pos.node(d - 1).type.name) && $pos.index(d - 1) === 0) d--;
  return d >= 1 ? d : null;
}

/** Selected blocks, side by side: the children `start` to `end` (excluded) of the node at `depth`. */
interface Siblings {
  depth: number;
  parent: Node;
  start: number;
  end: number;
  /** Where the parent's content starts. */
  base: number;
}

/** Where the index-th child of `s.parent` starts. */
function childPos(s: Siblings, index: number): number {
  let pos = s.base;
  for (let i = 0; i < index; i++) pos += s.parent.child(i).nodeSize;
  return pos;
}

/** The blocks the selection is in (or the selected blocks), as siblings. */
export function selectedSiblings(state: EditorState): Siblings | null {
  const { doc, selection } = state;
  const range = blockRange(selection);
  if (range) {
    const $from = doc.resolve(range.from);
    const parent = $from.parent;
    if (ITEM_LISTS.has(parent.type.name) || NOT_HERE.has(parent.type.name)) return null;
    const start = $from.index();
    let end = start;
    for (let pos = range.from; end < parent.childCount && pos < range.to; end++) pos += parent.child(end).nodeSize;
    return { depth: $from.depth, parent, start, end, base: $from.start() };
  }
  if (selection instanceof NodeSelection) {
    const $pos = selection.$from;
    if (ITEM_LISTS.has($pos.parent.type.name) || NOT_HERE.has($pos.parent.type.name)) return null;
    return { depth: $pos.depth, parent: $pos.parent, start: $pos.index(), end: $pos.index() + 1, base: $pos.start() };
  }
  const { $from, $to } = selection;
  const a = unitDepth($from);
  const b = unitDepth($to);
  if (a === null || b === null) return null;
  const depth = Math.min(a - 1, b - 1, $from.sharedDepth($to.pos));
  const parent = $from.node(depth);
  if (ITEM_LISTS.has(parent.type.name) || NOT_HERE.has(parent.type.name)) return null;
  return { depth, parent, start: $from.index(depth), end: $to.index(depth) + 1, base: $from.start(depth) };
}

function nestedType(state: EditorState): NodeType {
  return state.schema.nodes[NESTED]!;
}

/** Puts the selected blocks under the block above them (Tab). False when there is none to go under. */
export function indent(state: EditorState, dispatch?: Dispatch): boolean {
  const s = selectedSiblings(state);
  if (!s) return false;
  const type = nestedType(state);
  // A parent's first block is the parent itself: its children can't go under it any further.
  const first = s.parent.type === type ? 1 : 0;
  if (s.start <= first) return false;
  if (!s.parent.canReplaceWith(s.start - 1, s.end, type)) return false;
  if (!dispatch) return true;
  const { doc } = state;
  const above = s.parent.child(s.start - 1);
  const from = childPos(s, s.start);
  const to = childPos(s, s.end);
  const tr = state.tr;
  if (above.type === type) {
    // Already a parent: they become its last children.
    tr.wrap(new NodeRange(doc.resolve(from), doc.resolve(to), s.depth), [{ type }]);
    tr.join(from);
  } else {
    tr.wrap(new NodeRange(doc.resolve(from - above.nodeSize), doc.resolve(to), s.depth), [{ type }]);
  }
  dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Takes the selected blocks out of the block they are under (Shift+Tab): they go right after it, and the blocks that
 * were under it after them go under the last of them, so that nothing changes place on the page.
 */
export function outdent(state: EditorState, dispatch?: Dispatch): boolean {
  const s = selectedSiblings(state);
  if (!s) return false;
  const type = nestedType(state);
  if (s.parent.type !== type || s.start < 1 || s.depth < 1) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  const parentPos = state.doc.resolve(s.base).before(s.depth);
  const from = childPos(s, s.start);
  const to = childPos(s, s.end);
  const end = childPos(s, s.parent.childCount);
  // The blocks after them, under the last of them.
  if (s.end < s.parent.childCount) {
    const last = s.parent.child(s.end - 1);
    if (last.type === type) {
      tr.wrap(new NodeRange(tr.doc.resolve(to), tr.doc.resolve(end), s.depth), [{ type }]);
      tr.join(to);
    } else {
      tr.wrap(new NodeRange(tr.doc.resolve(to - last.nodeSize), tr.doc.resolve(end), s.depth), [{ type }]);
    }
  }
  // Out of the parent, after it.
  const $from = tr.doc.resolve(from);
  tr.lift(new NodeRange($from, tr.doc.resolve($from.end(s.depth)), s.depth), s.depth - 1);
  // The parent left alone: it is just its block again.
  const parent = tr.doc.nodeAt(parentPos);
  if (parent?.type === type && parent.childCount === 1) {
    const $in = tr.doc.resolve(parentPos + 1);
    tr.lift(new NodeRange($in, tr.doc.resolve(parentPos + 1 + parent.content.size), $in.depth), $in.depth - 1);
  }
  dispatch(tr.scrollIntoView());
  return true;
}

/** `node` with `inline` added at the end of its last block of text; where that text ends, from the node's start. */
function appendInline(node: Node, inline: Fragment): { node: Node; caret: number } | null {
  if (node.isTextblock) {
    const content = node.content.append(inline);
    if (!node.type.validContent(content)) return null;
    return { node: node.copy(content), caret: 1 + node.content.size };
  }
  const last = node.lastChild;
  if (!last || last.isAtom || node.isAtom) return null;
  const inner = appendInline(last, inline);
  if (!inner) return null;
  return { node: node.copy(node.content.replaceChild(node.childCount - 1, inner.node)), caret: 1 + node.content.size - last.nodeSize + inner.caret };
}

/**
 * `before` with the text `inline` joined to its last line, and `children` put under that line: the block the text
 * joins is the last one shown, as deep as it is.
 */
function joinInto(type: NodeType, before: Node, inline: Fragment, children: Node[]): { node: Node; caret: number } | null {
  if (before.type === type && before.childCount > 1) {
    const last = before.lastChild!;
    const inner = joinInto(type, last, inline, children);
    if (!inner) return null;
    return { node: before.copy(before.content.replaceChild(before.childCount - 1, inner.node)), caret: 1 + before.content.size - last.nodeSize + inner.caret };
  }
  const head = before.type === type ? before.firstChild! : before;
  const text = appendInline(head, inline);
  if (!text) return null;
  if (!children.length) return before.type === type ? { node: text.node, caret: text.caret } : text;
  return { node: type.create(before.type === type ? before.attrs : null, [text.node, ...children]), caret: 1 + text.caret };
}

/** The last block shown in `node`, when it is one without text (an image): where it starts, from the node's start. */
function lastAtom(node: Node): number | null {
  const last = node.lastChild;
  if (!last) return null;
  const offset = 1 + node.content.size - last.nodeSize;
  if (last.isAtom) return offset;
  const inner = lastAtom(last);
  return inner === null ? null : offset + inner;
}

/**
 * Joins the blocks on both sides of `cut` when either is a parent (Backspace at the start of the one after, Delete at
 * the end of the one before): the text of the one after goes at the end of the last line shown above, and its children
 * go under that line. Elsewhere ProseMirror's own join does it.
 */
export function joinAround(state: EditorState, cut: number, dispatch?: Dispatch): boolean {
  const type = nestedType(state);
  const $cut = state.doc.resolve(cut);
  const before = $cut.nodeBefore;
  const after = $cut.nodeAfter;
  if (!before || !after || (before.type !== type && after.type !== type)) return false;
  const head = after.type === type ? after.firstChild : after;
  if (!head?.isTextblock) return false;
  const children: Node[] = [];
  if (after.type === type) after.forEach((c, _, i) => i > 0 && children.push(c));
  const start = cut - before.nodeSize;
  const joined = joinInto(type, before, head.content, children);
  if (!joined) {
    // Below an image (or any block without text): it is selected, as ProseMirror does.
    const atom = before.type === type ? lastAtom(before) : null;
    if (atom === null) return false;
    if (dispatch) dispatch(state.tr.setSelection(NodeSelection.create(state.doc, start + atom)).scrollIntoView());
    return true;
  }
  if (!dispatch) return true;
  const tr = state.tr.replaceWith(start, cut + after.nodeSize, joined.node);
  tr.setSelection(TextSelection.create(tr.doc, start + joined.caret));
  dispatch(tr.scrollIntoView());
  return true;
}

/** Where the block the caret starts begins, for Backspace: the start of the first block it is the start of. */
function cutBefore($pos: ResolvedPos, type: NodeType): number | null {
  for (let d = $pos.depth - 1; d >= 0; d--) {
    if ($pos.index(d) > 0) return $pos.before(d + 1);
    const node = $pos.node(d);
    if (node.type.spec.isolating && node.type !== type) return null;
  }
  return null;
}

/** Where the block the caret ends finishes, for Delete. */
function cutAfter($pos: ResolvedPos, type: NodeType): number | null {
  for (let d = $pos.depth - 1; d >= 0; d--) {
    if ($pos.index(d) + 1 < $pos.node(d).childCount) return $pos.after(d + 1);
    const node = $pos.node(d);
    if (node.type.spec.isolating && node.type !== type) return null;
  }
  return null;
}

/** Backspace at the start of a block of text, next to a parent. */
export function joinBackward(state: EditorState, dispatch?: Dispatch): boolean {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.empty || sel.$from.parentOffset > 0) return false;
  const cut = cutBefore(sel.$from, nestedType(state));
  return cut !== null && joinAround(state, cut, dispatch);
}

/** Delete at the end of a block of text, next to a parent. */
export function joinForward(state: EditorState, dispatch?: Dispatch): boolean {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.empty || sel.$from.parentOffset < sel.$from.parent.content.size) return false;
  const cut = cutAfter(sel.$from, nestedType(state));
  return cut !== null && joinAround(state, cut, dispatch);
}

/**
 * Enter at the start of a parent's text: the new line goes above the parent, not as its first line (the text and its
 * children stay together, the caret with them).
 */
export function lineAbove(state: EditorState, dispatch?: Dispatch): boolean {
  const sel = state.selection;
  if (!(sel instanceof TextSelection) || !sel.empty) return false;
  const $pos = sel.$from;
  const d = $pos.depth;
  if (d < 2 || $pos.parentOffset > 0 || !$pos.parent.isTextblock || !$pos.parent.content.size) return false;
  if ($pos.node(d - 1).type !== nestedType(state) || $pos.index(d - 1) !== 0) return false;
  if (dispatch) dispatch(state.tr.insert($pos.before(d - 1), state.schema.nodes.paragraph!.create()).scrollIntoView());
  return true;
}

/** The parent whose own block holds the caret (the innermost), where it starts. */
function parentOfCaret(state: EditorState): number | null {
  const { $head } = state.selection;
  for (let d = $head.depth; d > 0; d--) {
    if ($head.node(d - 1).type.name !== NESTED) continue;
    // In a child: not the own block of a parent.
    if ($head.index(d - 1) > 0) return null;
    if ($head.node(d - 1).childCount > 1) return $head.before(d - 1);
  }
  return null;
}

/** Parents left with no children (by someone else's edit, or a deleted child): they become their block again. */
export function unwrapLonely(state: EditorState): Transaction | null {
  const type = nestedType(state);
  const lonely: number[] = [];
  state.doc.descendants((node, pos) => {
    if (node.isTextblock || node.isAtom) return false;
    if (node.type === type && node.childCount === 1) lonely.push(pos);
    return true;
  });
  if (!lonely.length) return null;
  const tr = state.tr;
  // From the last: the positions of the ones before stay right.
  for (const pos of lonely.reverse()) {
    const node = tr.doc.nodeAt(pos);
    if (node?.type !== type || node.childCount !== 1) continue;
    const $in = tr.doc.resolve(pos + 1);
    tr.lift(new NodeRange($in, tr.doc.resolve(pos + 1 + node.content.size), $in.depth), $in.depth - 1);
  }
  return tr.docChanged ? tr : null;
}

/** Backspace, Delete and Enter next to a parent: before the editor's own keys, which would split it apart. */
export const NestedBlockKeys = Extension.create({
  name: "nestedBlockKeys",
  priority: 200,
  addKeyboardShortcuts() {
    const view = () => this.editor.view;
    return {
      Backspace: () => joinBackward(view().state, view().dispatch),
      Delete: () => joinForward(view().state, view().dispatch),
      Enter: () => lineAbove(view().state, view().dispatch),
      // Folds or unfolds the parent the caret is in the own block of.
      "Mod-Enter": () => {
        const pos = parentOfCaret(view().state);
        if (pos === null) return false;
        toggleCollapse(view(), pos);
        return true;
      },
    };
  },
});

export const NestedBlock = TiptapNode.create<{ pageId: string | null }>({
  name: NESTED,
  group: "block",
  content: "block+",
  isolating: true,
  defining: true,
  // After lists (their own Tab) and code blocks (Tab indents code).
  priority: 90,

  addOptions() {
    // Where this device remembers the folded parents.
    return { pageId: null };
  },

  parseHTML() {
    return [
      { tag: "div[data-nested]", contentElement: (el) => (el as HTMLElement).querySelector<HTMLElement>(":scope > .nested-content") ?? (el as HTMLElement) },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-nested": "", class: "nested-block" }), ["div", { class: "nested-content" }, 0]];
  },

  // The arrow that folds the parent, left of its own block, then its blocks.
  addNodeView() {
    return ({ getPos, editor }) => {
      const dom = document.createElement("div");
      dom.className = "nested-block";
      dom.dataset.nested = "";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nested-toggle";
      button.contentEditable = "false";
      button.tabIndex = -1;
      const content = document.createElement("div");
      content.className = "nested-content";
      dom.append(button, content);
      const label = () => {
        const pos = getPos();
        const folded = typeof pos === "number" && isCollapsed(editor.state, pos);
        button.setAttribute("aria-expanded", String(!folded));
        button.setAttribute("aria-label", folded ? t("editor.nestedExpand") : t("editor.nestedCollapse"));
        button.title = `${folded ? t("editor.nestedExpand") : t("editor.nestedCollapse")} (${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+"}Enter)`;
      };
      label();
      // The editor keeps its focus and selection.
      button.addEventListener("mousedown", (e) => e.preventDefault());
      button.addEventListener("click", (e) => {
        e.preventDefault();
        const pos = getPos();
        if (typeof pos === "number") toggleCollapse(editor.view, pos);
      });
      return {
        dom,
        contentDOM: content,
        update: (node) => {
          if (node.type.name !== NESTED) return false;
          label();
          return true;
        },
        ignoreMutation: (m) => m.type !== "selection" && button.contains(m.target),
        stopEvent: (e) => button.contains(e.target as globalThis.Node),
      };
    };
  },

  addCommands() {
    return {
      indentBlock:
        () =>
        ({ state, dispatch }) =>
          indent(state, dispatch),
      outdentBlock:
        () =>
        ({ state, dispatch }) =>
          outdent(state, dispatch),
    };
  },

  addKeyboardShortcuts() {
    const view = () => this.editor.view;
    // In a block Tab is ours for, it stays in the page even when there is nothing to indent (as in Notion).
    const ours = () => selectedSiblings(this.editor.state) !== null;
    return {
      Tab: () => indent(view().state, view().dispatch) || ours(),
      "Shift-Tab": () => outdent(view().state, view().dispatch) || ours(),
    };
  },

  addProseMirrorPlugins() {
    return [
      collapsePlugin(NESTED, this.options.pageId),
      new Plugin({
        key: new PluginKey("nestedBlockTidy"),
        appendTransaction(trs, _old, state) {
          // Only after this person's own edits: everyone's editor would do it at once for someone else's.
          if (!trs.some((tr) => tr.docChanged && !tr.getMeta(ySyncPluginKey)?.isChangeOrigin)) return null;
          return unwrapLonely(state);
        },
      }),
    ];
  },
});
