import { COMPUTED_TYPES, type CellValue, type PropertyType } from "@nootion/shared";

/**
 * Filling cells by dragging a cell's handle, as in a spreadsheet: the handle at the corner of a cell is pulled up or
 * down its column, and on release the cells passed over take that cell's value.
 */

/** Whether a column's cells can be copied down: not those the database computes itself. */
export const canFill = (type: PropertyType) => !COMPUTED_TYPES.includes(type);

/**
 * The rows filled when the handle of `from` is dropped on `to`, among the rows shown in that order: those from the
 * one after (or before) `from` up to `to`, without `from` itself. Empty when `to` is `from` or isn't shown.
 */
export function fillRange(order: readonly string[], from: string, to: string | null): string[] {
  const a = order.indexOf(from);
  const b = to === null ? -1 : order.indexOf(to);
  if (a < 0 || b < 0 || a === b) return [];
  return a < b ? order.slice(a + 1, b + 1) : order.slice(b, a);
}

/** Whether two values of a cell are the same (lists by their items), to leave alone the cells that already have it. */
export function sameValue(a: CellValue | undefined, b: CellValue | undefined): boolean {
  const norm = (v: CellValue | undefined) => (v === undefined || v === "" || (Array.isArray(v) && v.length === 0) ? null : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** A copy of a value for another cell (lists and objects aren't shared between rows). */
export const copyValue = (v: CellValue): CellValue => (v !== null && typeof v === "object" ? (structuredClone(v) as CellValue) : v);
