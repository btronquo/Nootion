import { statusGroupOf, type SelectOption } from "@nootion/shared";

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
 * Moves an option dragged onto another one to its place: before it when dragged up, after it when dragged down.
 * A status option dropped on an option of another category joins that category.
 */
export function moveOptionTo(options: SelectOption[], status: boolean, id: string, targetId: string): SelectOption[] {
  const from = options.findIndex((x) => x.id === id);
  const to = options.findIndex((x) => x.id === targetId);
  if (from < 0 || to < 0 || from === to) return options;
  const target = options[to];
  const moved = status && statusGroupOf(target) !== statusGroupOf(options[from]) ? { ...options[from], group: statusGroupOf(target) } : options[from];
  const next = options.filter((_, i) => i !== from);
  next.splice(to, 0, moved);
  return next;
}
