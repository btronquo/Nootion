import { z } from "zod";
import type {
  CellValue,
  DatabaseProperty,
  DatabaseRow,
  DateValue,
  FileValue,
  PropertyType,
  RelatedRow,
  RollupValue,
  SelectOption,
} from "./databases.js";
import type { FormulaResult } from "./formula.js";
import { dateTimeFormat, intlLocale, t } from "./i18n/index.js";

// Kept here, not imported from databases.ts, which imports this module.
const hasOptions = (type: PropertyType) => type === "select" || type === "multi_select" || type === "status";
const isSingleOption = (type: PropertyType) => type === "select" || type === "status";
const STATUS_ORDER = ["todo", "in_progress", "done"] as const;
/** A column's options in display order: as arranged, and for a status column by category first. */
export function orderedOptions(prop: Pick<DatabaseProperty, "type" | "config">): SelectOption[] {
  const options = prop.config.options ?? [];
  if (prop.type !== "status") return options;
  return STATUS_ORDER.flatMap((g) => options.filter((o) => (o.group ?? "todo") === g));
}

/** Filters, sorts and groups of database views. Applied in the browser, on rows the reader can already see. */

export const VIEW_TYPES = ["table", "board", "list", "gallery", "calendar", "timeline"] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

export const FILTER_OPERATORS = [
  "contains",
  "not_contains",
  "is",
  "is_not",
  "starts_with",
  "ends_with",
  "eq",
  "neq",
  "gt",
  "lt",
  "gte",
  "lte",
  "before",
  "after",
  "on_or_before",
  "on_or_after",
  "between",
  "within",
  "checked",
  "unchecked",
  "is_empty",
  "is_not_empty",
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

/** Relative dates a date filter can compare to (or an exact YYYY-MM-DD date). */
export const RELATIVE_DATES = ["today", "tomorrow", "yesterday", "one_week_ago", "one_week_from_now", "one_month_ago", "one_month_from_now"] as const;
/** Periods of the "within" date operator, as saved by older versions (still understood). */
export const DATE_PERIODS = ["past_week", "past_month", "past_year", "next_week", "next_month", "next_year"] as const;

/**
 * "Is relative to today" (operator "within"): a period that moves with the current date.
 * Saved as "this:<unit>" (the current calendar week, month…), "past:<n>:<unit>" or "next:<n>:<unit>".
 */
export const RELATIVE_DIRECTIONS = ["this", "past", "next"] as const;
export const RELATIVE_UNITS = ["day", "week", "month", "year"] as const;
export type RelativeDirection = (typeof RELATIVE_DIRECTIONS)[number];
export type RelativeUnit = (typeof RELATIVE_UNITS)[number];
export interface RelativePeriod {
  direction: RelativeDirection;
  count: number;
  unit: RelativeUnit;
}

/** Reads a "within" value, old periods ("past_week") included. */
export function parseRelativePeriod(value: unknown): RelativePeriod | null {
  if (typeof value !== "string") return null;
  const legacy = /^(past|next)_(week|month|year)$/.exec(value);
  if (legacy) return { direction: legacy[1] as RelativeDirection, count: 1, unit: legacy[2] as RelativeUnit };
  const m = /^(this|past|next):(?:(\d{1,4}):)?(day|week|month|year)$/.exec(value);
  if (!m) return null;
  const direction = m[1] as RelativeDirection;
  const count = direction === "this" ? 1 : Number(m[2] ?? 1);
  if (!count) return null;
  return { direction, count, unit: m[3] as RelativeUnit };
}

export function formatRelativePeriod(p: RelativePeriod): string {
  return p.direction === "this" ? `this:${p.unit}` : `${p.direction}:${Math.max(1, Math.round(p.count))}:${p.unit}`;
}

/** "Is between": both ends of the range, "YYYY-MM-DD/YYYY-MM-DD" (relative dates allowed too). */
export function parseDateRange(value: unknown): [string, string] | null {
  if (typeof value !== "string") return null;
  const parts = value.split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return [parts[0], parts[1]];
}

export function formatDateRange(start: string, end: string): string {
  return start <= end ? `${start}/${end}` : `${end}/${start}`;
}

export interface ViewFilter {
  propertyId: string;
  operator: FilterOperator;
  /** Text, number, option id, user id ("me" for the reader), date or period. */
  value?: string | number | null;
}

export interface ViewSort {
  propertyId: string;
  direction: "asc" | "desc";
}

export const viewFilterSchema = z.object({
  propertyId: z.string().min(1).max(64),
  operator: z.enum(FILTER_OPERATORS),
  value: z
    .union([z.string().max(500), z.number().finite()])
    .nullable()
    .optional(),
});
export const viewSortSchema = z.object({ propertyId: z.string().min(1).max(64), direction: z.enum(["asc", "desc"]) });

/** How a column behaves in filters and sorts. */
export type FilterKind = "text" | "number" | "date" | "checkbox" | "select" | "multi_select" | "people" | "list";

export const FILTER_OPERATORS_BY_KIND: Record<FilterKind, FilterOperator[]> = {
  text: ["contains", "not_contains", "is", "is_not", "starts_with", "ends_with", "is_empty", "is_not_empty"],
  number: ["eq", "neq", "gt", "lt", "gte", "lte", "is_empty", "is_not_empty"],
  date: ["is", "before", "after", "on_or_before", "on_or_after", "between", "within", "is_empty", "is_not_empty"],
  checkbox: ["checked", "unchecked"],
  select: ["is", "is_not", "is_empty", "is_not_empty"],
  multi_select: ["contains", "not_contains", "is_empty", "is_not_empty"],
  people: ["contains", "not_contains", "is_empty", "is_not_empty"],
  list: ["contains", "not_contains", "is_empty", "is_not_empty"],
};

/** Operators that need no value. */
export const VALUELESS_OPERATORS: readonly FilterOperator[] = ["checked", "unchecked", "is_empty", "is_not_empty"];

/** What filters, sorts and groups read besides the rows. */
export interface ViewContext {
  properties: DatabaseProperty[];
  rows: DatabaseRow[];
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
  /** The reader, for "me" in person filters. */
  me?: string | null;
}

const TEXT_TYPES: readonly PropertyType[] = ["title", "text", "url", "email", "phone", "plugin"];
const NUMBER_TYPES: readonly PropertyType[] = ["number", "currency", "percent"];
const DATE_TYPES: readonly PropertyType[] = ["date", "created_time", "last_edited_time"];

export function filterKind(prop: DatabaseProperty, ctx: Pick<ViewContext, "rows">): FilterKind {
  const t = prop.type;
  if (TEXT_TYPES.includes(t)) return "text";
  if (NUMBER_TYPES.includes(t)) return "number";
  if (DATE_TYPES.includes(t)) return "date";
  if (t === "checkbox" || t === "select" || t === "multi_select") return t;
  if (t === "status") return "select";
  if (t === "unique_id") return "number";
  if (t === "person" || t === "created_by" || t === "last_edited_by") return "people";
  if (t === "relation" || t === "file") return "list";
  if (t === "rollup" || t === "formula") {
    // Computed columns take the type of what they produce.
    for (const row of ctx.rows) {
      const v = row.values[prop.id] as RollupValue | FormulaResult | null | undefined;
      if (!v || v.kind === "error") continue;
      if (v.kind === "list" || v.kind === "text") return "text";
      if (v.kind === "date") return "date";
      if (v.kind === "boolean") return "checkbox";
      return "number";
    }
    return "text";
  }
  return "text";
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Day (YYYY-MM-DD, local time) of a stored date or timestamp. */
function dayOf(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : localDay(d);
}

function shiftDay(days: number, months = 0, years = 0, now = new Date()): string {
  const d = new Date(now.getFullYear() + years, now.getMonth() + months, now.getDate() + days);
  return localDay(d);
}

function resolveDate(value: string, now: Date): string {
  switch (value) {
    case "today":
      return shiftDay(0, 0, 0, now);
    case "tomorrow":
      return shiftDay(1, 0, 0, now);
    case "yesterday":
      return shiftDay(-1, 0, 0, now);
    case "one_week_ago":
      return shiftDay(-7, 0, 0, now);
    case "one_week_from_now":
      return shiftDay(7, 0, 0, now);
    case "one_month_ago":
      return shiftDay(0, -1, 0, now);
    case "one_month_from_now":
      return shiftDay(0, 1, 0, now);
    default:
      return dayOf(value);
  }
}

/** First and last day (YYYY-MM-DD) of a relative period. Weeks start on Monday. */
export function relativePeriodBounds(value: unknown, now = new Date()): [string, string] | null {
  const p = parseRelativePeriod(value);
  if (!p) return null;
  const today = shiftDay(0, 0, 0, now);
  if (p.direction === "this") {
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    switch (p.unit) {
      case "day":
        return [today, today];
      case "week": {
        const fromMonday = (now.getDay() + 6) % 7;
        return [localDay(new Date(y, m, d - fromMonday)), localDay(new Date(y, m, d - fromMonday + 6))];
      }
      case "month":
        return [localDay(new Date(y, m, 1)), localDay(new Date(y, m + 1, 0))];
      case "year":
        return [`${y}-01-01`, `${y}-12-31`];
    }
  }
  const sign = p.direction === "past" ? -1 : 1;
  const n = sign * p.count;
  const other =
    p.unit === "day"
      ? shiftDay(n, 0, 0, now)
      : p.unit === "week"
        ? shiftDay(7 * n, 0, 0, now)
        : p.unit === "month"
          ? shiftDay(0, n, 0, now)
          : shiftDay(0, 0, n, now);
  return sign < 0 ? [other, today] : [today, other];
}

/** Plain text of a cell, for text filters, text sorts and groups. */
export function cellText(prop: DatabaseProperty, value: CellValue, ctx: Omit<ViewContext, "rows" | "me">): string {
  if (value === null || value === undefined) return "";
  switch (prop.type) {
    case "select":
    case "status":
      return prop.config.options?.find((o) => o.id === value)?.name ?? "";
    case "multi_select":
      return (value as string[])
        .map((id) => prop.config.options?.find((o) => o.id === id)?.name ?? "")
        .filter(Boolean)
        .join(", ");
    case "unique_id":
      return typeof value === "number" ? (prop.config.prefix ? `${prop.config.prefix}-${value}` : String(value)) : "";
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[])
        .map((id) => ctx.people[id] ?? "")
        .filter(Boolean)
        .join(", ");
    case "relation":
      return (value as string[])
        .map((id) => ctx.related[id]?.title ?? "")
        .filter(Boolean)
        .join(", ");
    case "file":
      return (value as FileValue[]).map((f) => f.name).join(", ");
    case "date":
      return (value as DateValue).start;
    case "checkbox":
      return value ? "true" : "";
    case "rollup": {
      const r = value as RollupValue;
      if (r.kind !== "list") return String(r.value);
      const target = ctx.rollupTargets[prop.id];
      return target
        ? r.values
            .map((v) => cellText(target, v, ctx))
            .filter(Boolean)
            .join(", ")
        : "";
    }
    case "formula": {
      const f = value as FormulaResult;
      if (f.kind === "error") return "";
      if (f.kind === "list") return f.value.join(", ");
      if (f.kind === "boolean") return f.value ? "true" : "";
      return String(f.value);
    }
    default:
      return String(value);
  }
}

function rawValue(prop: DatabaseProperty, row: DatabaseRow): CellValue {
  return prop.type === "title" ? row.title : (row.values[prop.id] ?? null);
}

/** Value of a cell as filters and sorts compare it, for the column's kind. */
function comparable(prop: DatabaseProperty, kind: FilterKind, row: DatabaseRow, ctx: ViewContext): string | number | boolean | string[] | null {
  const v = rawValue(prop, row);
  if (v === null || v === undefined) return kind === "checkbox" ? false : null;
  const computed = prop.type === "rollup" || prop.type === "formula" ? (v as RollupValue | FormulaResult) : null;
  switch (kind) {
    case "number":
      if (computed) return computed.kind !== "list" && computed.kind !== "error" && typeof computed.value === "number" ? computed.value : null;
      return typeof v === "number" ? v : null;
    case "date": {
      if (computed) return computed.kind === "date" ? dayOf(computed.value) : null;
      if (typeof v === "string") return dayOf(v);
      return dayOf((v as DateValue).start);
    }
    case "checkbox":
      if (computed) return computed.kind === "boolean" ? computed.value : false;
      return v === true;
    case "select":
      return typeof v === "string" ? v : null;
    case "multi_select":
    case "people":
      return Array.isArray(v) && v.length ? (v as string[]) : null;
    case "list": {
      const texts = prop.type === "relation" ? (v as string[]).map((id) => ctx.related[id]?.title ?? "") : (v as FileValue[]).map((f) => f.name);
      return texts.length ? texts : null;
    }
    default: {
      const s = cellText(prop, v, ctx);
      return s === "" ? null : s;
    }
  }
}

/** Whether a filter can be applied (the column exists, the operator fits it, a value is set when needed). */
export function isActiveFilter(f: ViewFilter, ctx: Pick<ViewContext, "properties" | "rows">): boolean {
  const prop = ctx.properties.find((p) => p.id === f.propertyId);
  if (!prop || !FILTER_OPERATORS_BY_KIND[filterKind(prop, ctx)].includes(f.operator)) return false;
  if (f.operator === "between") return !!parseDateRange(f.value);
  if (f.operator === "within") return !!parseRelativePeriod(f.value);
  return VALUELESS_OPERATORS.includes(f.operator) || (f.value !== null && f.value !== undefined && f.value !== "");
}

export function matchesFilter(row: DatabaseRow, f: ViewFilter, ctx: ViewContext, now = new Date()): boolean {
  const prop = ctx.properties.find((p) => p.id === f.propertyId)!;
  const kind = filterKind(prop, ctx);
  const v = comparable(prop, kind, row, ctx);
  const empty = v === null || v === false;
  if (f.operator === "is_empty") return kind === "checkbox" ? v === false : empty;
  if (f.operator === "is_not_empty") return kind === "checkbox" ? v === true : !empty;
  if (f.operator === "checked") return v === true;
  if (f.operator === "unchecked") return v !== true;
  const target = f.value!;

  switch (kind) {
    case "text": {
      const s = norm(typeof v === "string" ? v : "");
      const t = norm(String(target));
      switch (f.operator) {
        case "contains":
          return s.includes(t);
        case "not_contains":
          return !s.includes(t);
        case "is":
          return s === t;
        case "is_not":
          return s !== t;
        case "starts_with":
          return s.startsWith(t);
        case "ends_with":
          return s.endsWith(t);
      }
      return true;
    }
    case "number": {
      const n = Number(target);
      if (typeof v !== "number") return f.operator === "neq";
      switch (f.operator) {
        case "eq":
          return v === n;
        case "neq":
          return v !== n;
        case "gt":
          return v > n;
        case "lt":
          return v < n;
        case "gte":
          return v >= n;
        case "lte":
          return v <= n;
      }
      return true;
    }
    case "date": {
      if (typeof v !== "string") return false;
      if (f.operator === "within") {
        const b = relativePeriodBounds(target, now);
        return !!b && v >= b[0] && v <= b[1];
      }
      if (f.operator === "between") {
        const range = parseDateRange(target);
        if (!range) return true;
        const [a, b] = range.map((d) => resolveDate(d, now)).sort() as [string, string];
        return v >= a && v <= b;
      }
      const day = resolveDate(String(target), now);
      switch (f.operator) {
        case "is":
          return v === day;
        case "before":
          return v < day;
        case "after":
          return v > day;
        case "on_or_before":
          return v <= day;
        case "on_or_after":
          return v >= day;
      }
      return true;
    }
    case "select":
      return f.operator === "is" ? v === target : v !== target;
    case "multi_select":
    case "people": {
      const id = target === "me" ? ctx.me : String(target);
      const has = Array.isArray(v) && !!id && v.includes(id);
      return f.operator === "contains" ? has : !has;
    }
    case "list": {
      const t = norm(String(target));
      const has = Array.isArray(v) && v.some((s) => norm(s).includes(t));
      return f.operator === "contains" ? has : !has;
    }
  }
  return true;
}

const collators = new Map<string, Intl.Collator>();
const collator = {
  compare: (a: string, b: string) => {
    const locale = intlLocale();
    let c = collators.get(locale);
    if (!c) collators.set(locale, (c = new Intl.Collator(locale, { numeric: true, sensitivity: "base" })));
    return c.compare(a, b);
  },
};

function sortKey(prop: DatabaseProperty, kind: FilterKind, row: DatabaseRow, ctx: ViewContext): string | number | null {
  const v = comparable(prop, kind, row, ctx);
  if (v === null) return null;
  switch (kind) {
    case "checkbox":
      return v ? 1 : 0;
    case "select": {
      // Options sort in the order they were arranged, like Notion; statuses by category first.
      const options = orderedOptions(prop);
      const i = options.findIndex((o) => o.id === v);
      return i < 0 ? null : i;
    }
    case "multi_select": {
      const i = prop.config.options?.findIndex((o) => o.id === (v as string[])[0]) ?? -1;
      return i < 0 ? null : i;
    }
    case "people":
      return (v as string[]).map((id) => ctx.people[id] ?? "").join(", ");
    case "list":
      return (v as string[]).join(", ");
    default:
      return v as string | number;
  }
}

/** Column types a view's search box looks into, besides the row title. */
export const VIEW_SEARCH_TYPES: readonly PropertyType[] = ["text", "url", "email", "phone", "select", "multi_select", "status"];

/**
 * Rows matching the words typed in a view's search box: every word must be found in the row title, a text, URL,
 * email or phone cell, or the name of a chosen option. Case and accents are ignored. An empty query keeps every row.
 */
export function searchRows(rows: DatabaseRow[], properties: DatabaseProperty[], query: string): DatabaseRow[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  const searched = properties.filter((p) => VIEW_SEARCH_TYPES.includes(p.type));
  const optionName = (p: DatabaseProperty, id: unknown) => p.config.options?.find((o) => o.id === id)?.name ?? "";
  return rows.filter((row) => {
    const parts = [row.title];
    for (const p of searched) {
      const v = row.values[p.id];
      if (v === null || v === undefined) continue;
      if (Array.isArray(v)) parts.push(...v.map((id) => optionName(p, id)));
      else if (hasOptions(p.type)) parts.push(optionName(p, v));
      else if (typeof v === "string") parts.push(v);
    }
    const text = norm(parts.join("\n"));
    return words.every((w) => text.includes(w));
  });
}

/** Rows of a view: filtered (simple filters, all of them, then the advanced filter), then sorted (empty values last). */
export function applyView(
  ctx: ViewContext,
  config: { filters?: ViewFilter[]; filterMode?: "and" | "or"; simpleFilters?: ViewFilter[]; sorts?: ViewSort[] },
  now = new Date(),
): DatabaseRow[] {
  const simple = (config.simpleFilters ?? []).filter((f) => isActiveFilter(f, ctx));
  const filters = (config.filters ?? []).filter((f) => isActiveFilter(f, ctx));
  let rows = ctx.rows;
  if (simple.length) rows = rows.filter((r) => simple.every((f) => matchesFilter(r, f, ctx, now)));
  if (filters.length) {
    const any = config.filterMode === "or";
    rows = rows.filter((r) => (any ? filters.some((f) => matchesFilter(r, f, ctx, now)) : filters.every((f) => matchesFilter(r, f, ctx, now))));
  }
  const sorts = (config.sorts ?? [])
    .map((s) => ({ s, prop: ctx.properties.find((p) => p.id === s.propertyId) }))
    .filter((x): x is { s: ViewSort; prop: DatabaseProperty } => !!x.prop);
  if (!sorts.length) return rows;
  const keyed = rows.map((row) => ({ row, keys: sorts.map(({ prop }) => sortKey(prop, filterKind(prop, ctx), row, ctx)) }));
  keyed.sort((a, b) => {
    for (let i = 0; i < sorts.length; i++) {
      const x = a.keys[i]!;
      const y = b.keys[i]!;
      if (x === y) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      if (c) return sorts[i]!.s.direction === "desc" ? -c : c;
    }
    return 0;
  });
  return keyed.map((k) => k.row);
}

/** Types a view can be grouped by. */
export function canGroupBy(type: PropertyType): boolean {
  return type !== "title" && type !== "file" && type !== "button" && type !== "unique_id";
}

/** Types whose groups can receive rows (board drag and drop, "new" in a group). */
export function canMoveBetweenGroups(type: PropertyType): boolean {
  return ["select", "status", "multi_select", "checkbox", "person", "text", "url", "email", "phone", "number", "currency", "percent", "plugin"].includes(type);
}

export interface RowGroup {
  /** "" is the group of rows without a value. */
  key: string;
  label: string;
  option?: SelectOption;
  rows: DatabaseRow[];
}

const monthLabel = (d: Date) => dateTimeFormat({ month: "long", year: "numeric" }).format(d);

/** Keys (and labels) of the groups a row belongs to; a row can be in several groups (multi-select, people). */
function groupKeysOf(prop: DatabaseProperty, row: DatabaseRow, ctx: ViewContext): { key: string; label: string }[] {
  const v = rawValue(prop, row);
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length))
    return prop.type === "checkbox" ? [{ key: "false", label: t("group.unchecked") }] : [];
  switch (prop.type) {
    case "checkbox":
      return [{ key: String(v === true), label: v === true ? t("group.checked") : t("group.unchecked") }];
    case "select":
    case "status":
    case "multi_select":
      return (Array.isArray(v) ? (v as string[]) : [v as string])
        .filter((id) => prop.config.options?.some((o) => o.id === id))
        .map((id) => ({ key: id, label: "" }));
    case "person":
    case "created_by":
    case "last_edited_by":
      return (v as string[]).map((id) => ({ key: id, label: ctx.people[id] ?? "?" }));
    case "relation":
      return (v as string[]).map((id) => ({ key: id, label: ctx.related[id]?.title || t("common.untitled") }));
    case "date":
    case "created_time":
    case "last_edited_time": {
      const day = dayOf(typeof v === "string" ? v : (v as DateValue).start);
      const month = day.slice(0, 7);
      return [{ key: month, label: monthLabel(new Date(`${month}-01T00:00:00`)) }];
    }
    case "number":
    case "currency":
    case "percent":
      return [{ key: String(v), label: String(v) }];
    default: {
      const s = cellText(prop, v, ctx);
      return s ? [{ key: s, label: s }] : [];
    }
  }
}

/**
 * Groups the (already filtered and sorted) rows by a column. Select columns list all their options,
 * in order, so empty groups can still receive rows; other groups follow their natural order.
 */
export function groupRows(prop: DatabaseProperty, rows: DatabaseRow[], ctx: ViewContext): RowGroup[] {
  const groups = new Map<string, RowGroup>();
  const empty: RowGroup = { key: "", label: t("group.none", { name: prop.name.toLowerCase() }), rows: [] };
  if (hasOptions(prop.type)) {
    for (const o of orderedOptions(prop)) groups.set(o.id, { key: o.id, label: o.name, option: o, rows: [] });
  }
  if (prop.type === "checkbox") {
    groups.set("true", { key: "true", label: t("group.checked"), rows: [] });
    groups.set("false", { key: "false", label: t("group.unchecked"), rows: [] });
  }
  for (const row of rows) {
    const keys = groupKeysOf(prop, row, ctx);
    if (!keys.length) empty.rows.push(row);
    for (const k of keys) {
      let g = groups.get(k.key);
      if (!g) groups.set(k.key, (g = { key: k.key, label: k.label, rows: [] }));
      g.rows.push(row);
    }
  }
  let list = [...groups.values()];
  if (DATE_TYPES.includes(prop.type)) list.sort((a, b) => (a.key < b.key ? -1 : 1));
  else if (NUMBER_TYPES.includes(prop.type)) list.sort((a, b) => Number(a.key) - Number(b.key));
  else if (!hasOptions(prop.type) && prop.type !== "checkbox")
    list.sort((a, b) => collator.compare(a.label, b.label));
  if (prop.type !== "checkbox") list = [...list, empty];
  return list;
}

/** New value of a cell when its row moves from one group to another. */
export function moveToGroup(prop: DatabaseProperty, value: CellValue, from: string, to: string): CellValue {
  switch (prop.type) {
    case "checkbox":
      return to === "true";
    case "multi_select":
    case "person": {
      const list = ((value as string[] | null) ?? []).filter((id) => id !== from && id !== to);
      return to ? [...list, to] : list;
    }
    case "number":
    case "currency":
    case "percent":
      return to === "" ? null : Number(to);
    default:
      return to === "" ? null : to;
  }
}

/** Values a new row gets so it shows up in the view: simple "is" filters, and the group it was added to. */
export function initialValues(
  ctx: Pick<ViewContext, "properties" | "rows" | "me">,
  config: { filters?: ViewFilter[]; filterMode?: "and" | "or"; simpleFilters?: ViewFilter[] },
  group?: { prop: DatabaseProperty; key: string },
): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  const advanced = (config.filters ?? []).filter((f) => isActiveFilter(f, ctx));
  const simple = (config.simpleFilters ?? []).filter((f) => isActiveFilter(f, ctx));
  // With "or", a single matching filter is enough: don't guess which one. Simple filters always all apply.
  const filters = config.filterMode !== "or" || advanced.length === 1 ? [...simple, ...advanced] : simple;
  {
    for (const f of filters) {
      const prop = ctx.properties.find((p) => p.id === f.propertyId)!;
      if (isSingleOption(prop.type) && f.operator === "is") values[prop.id] = f.value as string;
      else if (prop.type === "multi_select" && f.operator === "contains") values[prop.id] = [f.value as string];
      else if (prop.type === "person" && f.operator === "contains") {
        const id = f.value === "me" ? ctx.me : (f.value as string);
        if (id) values[prop.id] = [id];
      } else if (prop.type === "checkbox" && (f.operator === "checked" || f.operator === "unchecked")) values[prop.id] = f.operator === "checked";
      else if (["number", "currency", "percent"].includes(prop.type) && f.operator === "eq") values[prop.id] = Number(f.value);
      else if (["text", "url", "email", "phone", "plugin"].includes(prop.type) && f.operator === "is") values[prop.id] = String(f.value);
    }
  }
  if (group && canMoveBetweenGroups(group.prop.type)) values[group.prop.id] = moveToGroup(group.prop, values[group.prop.id] ?? null, "", group.key);
  return values;
}

/** Column a calendar places its rows on: the chosen one, or else the first date column. */
export function calendarDateProp(properties: DatabaseProperty[], dateProperty?: string | null): DatabaseProperty | undefined {
  const chosen = properties.find((p) => p.id === dateProperty && DATE_TYPES.includes(p.type));
  return chosen ?? properties.find((p) => p.type === "date") ?? properties.find((p) => DATE_TYPES.includes(p.type));
}

/** Days (YYYY-MM-DD) a row covers on a calendar: its date, or every day of its date range. */
export function rowDays(prop: DatabaseProperty, row: DatabaseRow): string[] {
  const v = rawValue(prop, row);
  if (!v) return [];
  const start = dayOf(typeof v === "string" ? v : (v as DateValue).start);
  const endRaw = typeof v === "string" ? null : (v as DateValue).end;
  const end = endRaw ? dayOf(endRaw) : start;
  if (end <= start) return [start];
  const days: string[] = [];
  const d = new Date(`${start}T00:00:00`);
  // A year at most, so a mistyped range doesn't fill the calendar.
  for (let i = 0; i < 366; i++) {
    const day = localDay(d);
    if (day > end) break;
    days.push(day);
    d.setDate(d.getDate() + 1);
  }
  return days;
}

/** Moves a stored date (YYYY-MM-DD, with or without a time) by some days, keeping the time. */
export function shiftDate(value: string, days: number): string {
  const day = value.slice(0, 10);
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + days);
  return localDay(d) + value.slice(10);
}

/** Number of days from one YYYY-MM-DD day to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86400000);
}

export { localDay };
