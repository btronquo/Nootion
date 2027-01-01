import { Extension, type ChainedCommands, type Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { hasAttr } from "./blockAttrs";
import { isChild, selectBlocks } from "./blockSelection";

/** A block of the page, where it starts. */
export interface Block {
  node: Node;
  pos: number;
}

/** What a block can be turned into, from the menu of its handle. */
export const TURN_INTO = ["paragraph", "h1", "h2", "h3", "h4", "bulletList", "orderedList", "taskList", "blockquote", "callout", "codeBlock"] as const;
export type TurnInto = (typeof TURN_INTO)[number];

/** Still the same block at the same place (the page may have changed under an open menu)? */
export function stillThere(editor: Editor, b: Block): boolean {
  return editor.state.doc.nodeAt(b.pos) === b.node;
}

/** Blocks made of text (or of lists and quotes of text) can be turned into another kind. */
export function canTurnInto(b: Block): boolean {
  if (b.node.isTextblock) return true;
  if (["bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "callout"].includes(b.node.type.name)) {
    let onlyText = true;
    b.node.descendants((n) => {
      if (n.isBlock && !n.isTextblock && !["bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "callout"].includes(n.type.name))
        onlyText = false;
      return onlyText;
    });
    return onlyText;
  }
  return false;
}

/** What the block is now, to tick it in "Turn into". */
export function currentKind(b: Block): TurnInto | null {
  const n = b.node;
  if (n.type.name === "heading") return `h${n.attrs.level}` as TurnInto;
  if (n.type.name === "listItem" || n.type.name === "taskItem") return null;
  return (TURN_INTO as readonly string[]).includes(n.type.name) ? (n.type.name as TurnInto) : null;
}

const MAKE: Record<TurnInto, (c: ChainedCommands) => ChainedCommands> = {
  paragraph: (c) => c,
  h1: (c) => c.setHeading({ level: 1 }),
  h2: (c) => c.setHeading({ level: 2 }),
  h3: (c) => c.setHeading({ level: 3 }),
  h4: (c) => c.setHeading({ level: 4 }),
  bulletList: (c) => c.toggleBulletList(),
  orderedList: (c) => c.toggleOrderedList(),
  taskList: (c) => c.toggleTaskList(),
  blockquote: (c) => c.setBlockquote(),
  callout: (c) => c.setCallout(),
  codeBlock: (c) => c.setCodeBlock(),
};

export function turnInto(editor: Editor, b: Block, kind: TurnInto) {
  // The caret at the end of the text, not all of it selected: the formatting toolbar would show over it.
  return turnIntoSteps(editor.chain().focus(), b, kind)
    .command(({ tr }) => {
      tr.setSelection(TextSelection.create(tr.doc, tr.selection.to));
      return true;
    })
    .run();
}

/** What the selected blocks all are, to tick it in "Turn into" (null when they differ). */
export function currentKindOf(blocks: Block[]): TurnInto | null {
  const kinds = new Set(blocks.map(currentKind));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

const LISTS = ["bulletList", "orderedList", "taskList"];

/**
 * Turns several blocks side by side (a block selection) into `kind` at once, in one step of the history, as in Notion.
 * Each keeps its color and its links; made into a list, they are the items of one list. They stay selected, so another
 * action of the menu can follow.
 */
export function turnIntoBlocks(editor: Editor, blocks: Block[], kind: TurnInto) {
  const todo = blocks.filter(canTurnInto).sort((a, b) => a.pos - b.pos);
  if (!todo.length) return false;
  const first = todo[0]!;
  const last = todo[todo.length - 1]!;
  let chain = editor.chain().focus();
  // From the last to the first: turning a block changes nothing before it, so the positions of the others still hold.
  for (const b of [...todo].reverse()) chain = turnIntoSteps(chain, b, kind);
  return chain
    .command(({ tr }) => {
      const from = tr.mapping.map(first.pos, -1);
      const to = tr.mapping.map(last.pos + last.node.nodeSize, 1);
      // Each block was made into a list of its own: side by side, they become one list (a numbered one counts on).
      if (LISTS.includes(kind)) {
        const joins: number[] = [];
        tr.doc.nodesBetween(from, to, (node, pos, parent, index) => {
          if (parent && index > 0 && node.type.name === kind && parent.child(index - 1).type.name === kind && pos > from && pos < to) joins.push(pos);
          return !LISTS.includes(node.type.name);
        });
        for (const at of joins.reverse()) tr.join(at);
      }
      // Selected again: the blocks holding the first and the last text, side by side in the deepest parent they share
      // (the page, or the list they now make).
      const $a = tr.doc.resolve(tr.mapping.map(first.pos + 1, 1));
      const $b = tr.doc.resolve(tr.mapping.map(last.pos + last.node.nodeSize - 1, -1));
      const depth = $a.sharedDepth($b.pos);
      if (depth < $a.depth && depth < $b.depth && $a.pos < $b.pos) selectBlocks(tr, $a.before(depth + 1), $b.after(depth + 1));
      else tr.setSelection(TextSelection.near($b, -1));
      return true;
    })
    .run();
}

/** The steps that turn one block into `kind`, added to `chain` (see turnInto). */
function turnIntoSteps(chain: ChainedCommands, b: Block, kind: TurnInto): ChainedCommands {
  const { pos, node } = b;
  // The whole text of the block selected, out of its lists and quotes, then made into the new kind.
  const selected = chain.command(({ tr }) => {
    tr.setSelection(TextSelection.between(tr.doc.resolve(pos + 1), tr.doc.resolve(pos + node.nodeSize - 1)));
    return true;
  });
  return MAKE[kind](selected.clearNodes()).command(({ tr }) => {
    // The block keeps its color, and links to it keep working.
    const { color, blockId } = node.attrs;
    if (color || blockId) {
      let at = tr.mapping.map(pos, -1);
      let target = tr.doc.nodeAt(at);
      // A list: its first item.
      if (target && LISTS.includes(target.type.name) && target.firstChild) {
        at += 1;
        target = target.firstChild;
      }
      if (target && hasAttr(target, "blockId"))
        tr.setNodeMarkup(at, undefined, { ...target.attrs, ...(blockId ? { blockId } : {}), ...(color && hasAttr(target, "color") ? { color } : {}) });
    }
    return true;
  });
}

/** A copy of the block that links don't point at, and that nobody has edited yet. */
function withoutIds(node: Node): Node {
  const attrs = { ...node.attrs };
  for (const k of ["blockId", "editedBy", "editedByName", "editedAt"]) if (k in attrs) attrs[k] = null;
  const content: Node[] = [];
  node.content.forEach((c) => content.push(c.isText ? c : withoutIds(c)));
  return node.type.create(attrs, content, node.marks);
}

export function duplicateBlock(editor: Editor, b: Block) {
  const after = b.pos + b.node.nodeSize;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.insert(after, withoutIds(b.node));
      tr.setSelection(NodeSelection.create(tr.doc, after));
      return true;
    })
    .run();
}

export function deleteBlock(editor: Editor, b: Block) {
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.delete(b.pos, b.pos + b.node.nodeSize);
      return true;
    })
    .run();
}

/** Swaps the block with the one before (-1) or after (1) it, in the same parent. False when there is none. */
export function moveBlock(editor: Editor, b: Block, dir: -1 | 1): boolean {
  const $pos = editor.state.doc.resolve(b.pos);
  const index = $pos.index();
  const parent = $pos.parent;
  // A parent's own first block stays first: its children move among themselves.
  const first = parent.type.name === "nestedBlock" ? 1 : 0;
  if (index < first) return false;
  const other = dir === -1 ? (index > first ? parent.child(index - 1) : null) : index < parent.childCount - 1 ? parent.child(index + 1) : null;
  if (!other) return false;
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      if (dir === -1) {
        const start = b.pos - other.nodeSize;
        tr.delete(b.pos, b.pos + b.node.nodeSize).insert(start, b.node);
        tr.setSelection(NodeSelection.create(tr.doc, start));
      } else {
        const end = b.pos + b.node.nodeSize;
        tr.delete(end, end + other.nodeSize).insert(b.pos, other);
        tr.setSelection(NodeSelection.create(tr.doc, b.pos + other.nodeSize));
      }
      return true;
    })
    .run();
}

/** The block the selection is in (or the selected block): the top-level one, the list item in a list, a parent's child. */
export function blockAtSelection(editor: Editor): Block | null {
  const sel = editor.state.selection;
  if (sel instanceof NodeSelection) return { node: sel.node, pos: sel.from };
  const $from = sel.$from;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === "listItem" || n.type.name === "taskItem" || d === 1 || isChild($from, d)) return { node: n, pos: $from.before(d) };
  }
  return null;
}

/** Ctrl+D duplicates the block, Ctrl+Shift+↑/↓ moves it, as in Notion. */
export const BlockShortcuts = Extension.create({
  name: "blockShortcuts",
  addKeyboardShortcuts() {
    const run = (fn: (b: Block) => boolean | void) => () => {
      const b = blockAtSelection(this.editor);
      if (!b) return false;
      return fn(b) !== false;
    };
    return {
      "Mod-d": run((b) => duplicateBlock(this.editor, b)),
      "Mod-Shift-ArrowUp": run((b) => moveBlock(this.editor, b, -1)),
      "Mod-Shift-ArrowDown": run((b) => moveBlock(this.editor, b, 1)),
    };
  },
});
