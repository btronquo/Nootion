import { z } from "zod";

/**
 * How the properties of a database row opened as a page are shown above its content:
 * - "shown": every property is listed (those hidden one by one go under "N more properties");
 * - "collapsed": a single "Properties" line that opens the list;
 * - "hidden": nothing, until the page's menu shows them again.
 */
export const PROPERTIES_DISPLAYS = ["shown", "collapsed", "hidden"] as const;
export type PropertiesDisplay = (typeof PROPERTIES_DISPLAYS)[number];
export const propertiesDisplaySchema = z.enum(PROPERTIES_DISPLAYS);

/**
 * Where one property shows in the list of an opened row, for every row of its database:
 * - "always": always listed (the default);
 * - "hideEmpty": listed only when it has a value;
 * - "hide": always under "N more properties".
 */
export const PROPERTY_VISIBILITIES = ["always", "hideEmpty", "hide"] as const;
export type PropertyVisibility = (typeof PROPERTY_VISIBILITIES)[number];
export const propertyVisibilitySchema = z.enum(PROPERTY_VISIBILITIES);

/** The display a reader gets on a page: the page's own choice, else their personal one from Appearance. */
export function propertiesDisplayOf(page: PropertiesDisplay | null | undefined, personal: PropertiesDisplay | null | undefined): PropertiesDisplay {
  return page ?? personal ?? "shown";
}

/** A cell that shows nothing: no value, an empty text or list, an unchecked box. */
export function isEmptyCell(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

/** A button has no value: "Hide when empty" would always hide it. */
const NO_VALUE = new Set(["button"]);

/**
 * Splits the properties of a row between those listed and those under "N more properties", following each
 * property's visibility. A button set to "Hide when empty" stays listed: it never has a value.
 */
export function splitRowProperties<P extends { type: string; id: string; config: { pageVisibility?: PropertyVisibility } }>(
  properties: P[],
  values: Record<string, unknown>,
): { shown: P[]; more: P[] } {
  const shown: P[] = [];
  const more: P[] = [];
  for (const p of properties) {
    const v = p.config.pageVisibility ?? "always";
    const hidden = v === "hide" || (v === "hideEmpty" && !NO_VALUE.has(p.type) && isEmptyCell(values[p.id]));
    (hidden ? more : shown).push(p);
  }
  return { shown, more };
}
