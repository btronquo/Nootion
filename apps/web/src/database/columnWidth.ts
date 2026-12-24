import type { PropertyType } from "@nootion/shared";

const DEFAULT_WIDTH = 180;
const TITLE_WIDTH = 260;
/** A checkbox column only needs room for its box, as in Notion. */
const CHECKBOX_WIDTH = 44;
const MIN_WIDTH = 80;
const MAX_WIDTH = 1200;

/** Width of a column that was never resized. */
export function defaultWidth(type: PropertyType): number {
  if (type === "title") return TITLE_WIDTH;
  if (type === "checkbox") return CHECKBOX_WIDTH;
  return DEFAULT_WIDTH;
}

/** Width a resize may set, kept within the column's bounds. */
export function clampWidth(type: PropertyType, width: number): number {
  const min = type === "checkbox" ? CHECKBOX_WIDTH : MIN_WIDTH;
  return Math.max(min, Math.min(MAX_WIDTH, Math.round(width)));
}

/** Too narrow for the property's name: its header shows the icon alone. */
export function isCompact(width: number): boolean {
  return width < MIN_WIDTH;
}
