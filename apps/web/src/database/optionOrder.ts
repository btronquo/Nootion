import type { SelectOption } from "@nootion/shared";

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
