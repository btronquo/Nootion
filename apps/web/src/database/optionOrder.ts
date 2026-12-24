import { statusGroupOf, type SelectOption, type StatusGroup } from "@nootion/shared";
import type { ListPlace } from "./listDrag";

/**
 * The options already chosen first, then the others, each part keeping the column's order.
 * `pinned` is the selection taken when the picker opened, so ticking an option does not move it under the pointer.
 */
export function pinnedFirst(options: SelectOption[], pinned: readonly string[]): SelectOption[] {
  if (!pinned.length) return options;
  const set = new Set(pinned);
  return [...options.filter((o) => set.has(o.id)), ...options.filter((o) => !set.has(o.id))];
}

/** The option a typed query starts on: the exact match when there is one, otherwise the first one listed. */
export function startIndex(visible: SelectOption[], exactId: string | undefined): number {
  const i = exactId ? visible.findIndex((o) => o.id === exactId) : -1;
  return i < 0 ? 0 : i;
}

/** The options an option moves among: all of them, or for a status column those of its category. */
function siblings(options: SelectOption[], status: boolean, o: SelectOption): SelectOption[] {
  return status ? options.filter((x) => statusGroupOf(x) === statusGroupOf(o)) : options;
}

/**
 * Moves an option one place up (-1) or down (1) in the column's order, a status option within its category.
 * Ids are kept, so the cells holding the option follow it. Returns the same array when it cannot move.
 */
export function moveOption(options: SelectOption[], status: boolean, id: string, delta: -1 | 1): SelectOption[] {
  const o = options.find((x) => x.id === id);
  if (!o) return options;
  const list = siblings(options, status, o);
  const other = list[list.indexOf(o) + delta];
  if (!other) return options;
  const next = [...options];
  next[options.indexOf(o)] = other;
  next[options.indexOf(other)] = o;
  return next;
}

/** Whether an option can still move up (-1) or down (1). */
export function canMove(options: SelectOption[], status: boolean, id: string, delta: -1 | 1): boolean {
  return moveOption(options, status, id, delta) !== options;
}

/**
 * Puts a dragged option after or before another one (with no neighbour, last), a status option in the category it
 * was dropped in. Ids are kept, so the cells holding it follow it. Returns the same array when nothing changes.
 */
export function placeOption(options: SelectOption[], status: boolean, id: string, place: ListPlace): SelectOption[] {
  const o = options.find((x) => x.id === id);
  if (!o) return options;
  const group = status && place.group ? (place.group as StatusGroup) : undefined;
  const moved = group && group !== statusGroupOf(o) ? { ...o, group } : o;
  const rest = options.filter((x) => x.id !== id);
  const anchor = place.afterId ?? place.beforeId;
  const at = anchor === undefined ? rest.length : rest.findIndex((x) => x.id === anchor) + (place.afterId !== undefined ? 1 : 0);
  if (anchor !== undefined && rest.every((x) => x.id !== anchor)) return options;
  const next = [...rest];
  next.splice(at, 0, moved);
  return moved === o && next.every((x, i) => x === options[i]) ? options : next;
}
