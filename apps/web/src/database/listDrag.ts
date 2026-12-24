// Geometry of an item moved up or down a list with the mouse (the options of a select, useOptionDrag.ts): where it
// lands, and how the others make room. The list may hold headers (a status's categories) and gaps between items.

/** An item's place in the list, measured once as the drag starts. */
export interface ListBox {
  top: number;
  height: number;
}

/** What a list item is: an option (its id) or the header of a status category (its group). */
export interface ListItem {
  id?: string;
  group?: string;
}

/** Where an option goes: after or before another one, and for a status, in which category. */
export interface ListPlace {
  afterId?: string;
  beforeId?: string;
  group?: string;
}

/** How far the moved item can go: from the top of the first item to the bottom of the last one. */
export function clampOffsetY(boxes: ListBox[], from: number, dy: number): number {
  const first = boxes[0];
  const last = boxes[boxes.length - 1];
  const b = boxes[from];
  return Math.max(first.top - b.top, Math.min(last.top + last.height - b.top - b.height, dy));
}

/**
 * The place the item at `from`, moved by `dy` pixels, would take. Its leading edge (the bottom one going down, the top
 * one going up) passing the middle of a neighbour takes that neighbour's place. `lo` and `hi` bound the result.
 */
export function dropIndexY(boxes: ListBox[], from: number, dy: number, lo = 0, hi = boxes.length - 1): number {
  const top = boxes[from].top + dy;
  const bottom = top + boxes[from].height;
  let k = from;
  boxes.forEach((b, j) => {
    const middle = b.top + b.height / 2;
    if (j > from && dy > 0 && bottom > middle) k++;
    if (j < from && dy < 0 && top < middle) k--;
  });
  return Math.max(lo, Math.min(hi, k));
}

/** The room the moved item leaves behind: its height and the gap that follows it (or comes before, for the last one). */
export function pitchOf(boxes: ListBox[], from: number): number {
  const b = boxes[from];
  const next = boxes[from + 1];
  const prev = boxes[from - 1];
  const gap = next ? next.top - b.top - b.height : prev ? b.top - prev.top - prev.height : 0;
  return b.height + Math.max(0, gap);
}

/** How far another item (at `i`) slides while the one at `from` is over place `to`. */
export function shiftOfY(i: number, from: number, to: number, pitch: number): number {
  if (from < i && i <= to) return -pitch;
  if (to <= i && i < from) return pitch;
  return 0;
}

/** How far the item at `from` moves to reach place `to`: its bottom against the bottom of `to` going down, its top against its top going up. */
export function slotOffsetY(boxes: ListBox[], from: number, to: number): number {
  const a = boxes[from];
  const b = boxes[to];
  return to > from ? b.top + b.height - a.top - a.height : to < from ? b.top - a.top : 0;
}

/**
 * Where the item at `from` ends once moved to place `to`: next to the option before it (or else the one after it),
 * in the category of the nearest header above. Nothing around it: an empty category, the option goes last.
 */
export function dropPlace(items: ListItem[], from: number, to: number): ListPlace {
  const seq = items.filter((_, i) => i !== from);
  seq.splice(to, 0, items[from]);
  const place: ListPlace = {};
  for (let i = to - 1; i >= 0; i--)
    if (seq[i].group !== undefined) {
      place.group = seq[i].group;
      break;
    }
  const prev = seq[to - 1];
  const next = seq[to + 1];
  if (prev?.id !== undefined) place.afterId = prev.id;
  else if (next?.id !== undefined) place.beforeId = next.id;
  return place;
}
