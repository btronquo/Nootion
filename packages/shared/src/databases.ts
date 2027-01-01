import { z } from "zod";
import { propertyVisibilitySchema } from "./page-properties.js";
import type { PageRole } from "./pages.js";
import { CALC_FUNCTIONS, type CalcFunction, type CalcResult } from "./calculations.js";
import type { FormulaResult } from "./formula.js";
import { VIEW_TYPES, viewFilterSchema, viewSortSchema, type ViewFilter, type ViewSort, type ViewType } from "./views.js";
import { t } from "./i18n/index.js";
import { buttonConfigSchema } from "./buttons.js";

export const PROPERTY_TYPES = [
  "title",
  "text",
  "number",
  "currency",
  "percent",
  "date",
  "select",
  "multi_select",
  "status",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "file",
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
  "unique_id",
  "relation",
  "rollup",
  "formula",
  "button",
  "plugin",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** Types computed by the server; their cells cannot be edited. */
export const COMPUTED_TYPES: readonly PropertyType[] = ["created_time", "last_edited_time", "created_by", "last_edited_by", "unique_id", "rollup", "formula", "button"];
/** Types whose cells hold user ids. */
export const PEOPLE_TYPES: readonly PropertyType[] = ["person", "created_by", "last_edited_by"];
/** Types that need their own settings: a column can't be converted to or from them. */
export const STRUCTURAL_TYPES: readonly PropertyType[] = ["relation", "rollup", "formula", "button", "plugin"];
/** Types that can be created by users (the title column always exists, exactly once). */
export const CREATABLE_TYPES = PROPERTY_TYPES.filter((t) => t !== "title");

export const OPTION_COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export type OptionColor = (typeof OPTION_COLORS)[number];

/** Categories of a status column's options, in workflow order (like Notion's To-do / In progress / Complete). */
export const STATUS_GROUPS = ["todo", "in_progress", "done"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

export const selectOptionSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  color: z.enum(OPTION_COLORS).default("gray"),
  /** status: the category the option belongs to. */
  group: z.enum(STATUS_GROUPS).optional(),
});
export type SelectOption = z.infer<typeof selectOptionSchema>;

/** Types whose cells hold one option id. */
export const SINGLE_OPTION_TYPES: readonly PropertyType[] = ["select", "status"];
/** Types whose settings hold a list of options. */
export const OPTION_TYPES: readonly PropertyType[] = ["select", "multi_select", "status"];
export const hasOptions = (type: PropertyType) => OPTION_TYPES.includes(type);
export const isSingleOption = (type: PropertyType) => SINGLE_OPTION_TYPES.includes(type);

/** Category of a status option (options without one count as "to do"). */
export const statusGroupOf = (o: Pick<SelectOption, "group"> | undefined): StatusGroup => o?.group ?? "todo";

/**
 * Options as stored for a column type: a status column's options all have a category and are
 * sorted by category (keeping their order inside each one); other columns' have none.
 */
export function normalizeOptions(type: PropertyType, options: SelectOption[]): SelectOption[] {
  if (type !== "status") return options.map(({ group: _g, ...o }) => o);
  return STATUS_GROUPS.flatMap((g) => options.filter((o) => statusGroupOf(o) === g).map((o) => ({ ...o, group: g })));
}

/** Text of a unique id: its number, after the column's prefix (TASK-12). */
export function uniqueIdText(prop: Pick<DatabaseProperty, "config">, value: CellValue): string {
  if (typeof value !== "number") return "";
  return prop.config.prefix ? `${prop.config.prefix}-${value}` : String(value);
}

/** Address a phone number calls (tel:), or null when it has no digit. */
export function phoneHref(value: string): string | null {
  const n = value.replace(/[^\d+]/g, "");
  return /\d/.test(n) ? `tel:${n}` : null;
}

/** Options a new status column starts with. */
export function defaultStatusOptions(): SelectOption[] {
  return [
    { id: "not_started", name: t("status.notStarted"), color: "gray", group: "todo" },
    { id: "in_progress", name: t("status.inProgress"), color: "blue", group: "in_progress" },
    { id: "done", name: t("status.done"), color: "green", group: "done" },
  ];
}

/**
 * The currencies offered for currency columns and as the default of an account (ISO 4217). A column keeps any other
 * code it was given (over the API).
 */
export const CURRENCIES = [
  "EUR",
  "USD",
  "GBP",
  "CHF",
  "CAD",
  "AUD",
  "NZD",
  "JPY",
  "CNY",
  "HKD",
  "SGD",
  "KRW",
  "INR",
  "BRL",
  "MXN",
  "ZAR",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "TRY",
  "ILS",
] as const;
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);

/** Longest description of a column, in characters. */
export const PROPERTY_DESCRIPTION_MAX = 1000;

export const propertyConfigSchema = z
  .object({
    /** select / multi_select / status */
    options: z.array(selectOptionSchema).max(500).optional(),
    /** currency: ISO 4217 code */
    currency: currencySchema.optional(),
    /** number / currency / percent */
    decimals: z.number().int().min(0).max(8).optional(),
    /** date */
    includeTime: z.boolean().optional(),
    /** percent: shown as a number (default) or as a progress bar */
    showAs: z.enum(["number", "bar"]).optional(),
    /** unique_id: written before the number, e.g. TASK for TASK-12 */
    prefix: z
      .string()
      .trim()
      .regex(/^[\p{L}\p{N}_]{0,20}$/u)
      .optional(),
    /** relation: the related database. Set at creation. */
    databaseId: z.string().min(1).optional(),
    /** relation: the matching property in the related database, for two-way relations. Managed by the server. */
    twinPropertyId: z.string().min(1).nullable().optional(),
    /**
     * relation of a database to itself with a meaning: "parent" and its twin "children" make sub-items, "blocks" and
     * its twin "blockedBy" make dependencies. Set by the server when the option is turned on; fixed afterwards.
     */
    role: z.enum(["parent", "children", "blocks", "blockedBy"]).optional(),
    /** relation with the "blocks" role: moving a row's dates moves the rows it blocks by as many days. */
    shiftDependents: z.boolean().optional(),
    /** rollup: relation of this database to follow */
    relationPropertyId: z.string().min(1).optional(),
    /** rollup: property of the related database to compute */
    targetPropertyId: z.string().min(1).optional(),
    /** rollup: what to compute */
    rollupFunction: z.enum(["show_original", ...CALC_FUNCTIONS] as [string, ...string[]]).optional(),
    /** formula: the expression, e.g. prop("Montant") * 1.2 */
    expression: z.string().max(5000).optional(),
    /** formula: how a number result is shown (with currency / decimals above) */
    formulaFormat: z.enum(["number", "currency", "percent"]).optional(),
    /** button: what it does when clicked */
    button: buttonConfigSchema.optional(),
    /** any type: a short note on what the column is for, shown when its header is hovered */
    description: z.string().trim().max(PROPERTY_DESCRIPTION_MAX).optional(),
    /** any type: where it shows in the list of a row opened as a page (see PropertyVisibility); "always" when absent */
    pageVisibility: propertyVisibilitySchema.optional(),
    /**
     * file: the first image of the column's cell is the cover of each row, shown on its page, its gallery card and
     * public pages, before a cover set by hand (which comes back once the cell has no image). One column at most.
     */
    cover: z.boolean().optional(),
    /** plugin: the plugin and which of its column types draws and edits the cells. Set at creation. */
    plugin: z.object({ id: z.string().regex(/^[a-z0-9_]{2,40}$/), type: z.string().regex(/^[a-z0-9_]{2,40}$/) }).optional(),
  })
  .strict();
export type PropertyConfig = z.infer<typeof propertyConfigSchema>;

/** The file column whose first image is the cover of each row (see PropertyConfig.cover), if any. */
export function coverPropertyOf<T extends Pick<DatabaseProperty, "type" | "config">>(properties: readonly T[]): T | undefined {
  return properties.find((p) => p.type === "file" && p.config.cover === true);
}

export interface DatabaseProperty {
  id: string;
  name: string;
  type: PropertyType;
  config: PropertyConfig;
  position: number;
}

export interface DateValue {
  start: string;
  end?: string | null;
}
export interface FileValue {
  id: string;
  name: string;
}

/** Computed value of a rollup cell. */
export type RollupValue =
  | { kind: "list"; values: CellValue[] }
  | CalcResult;

/** Value stored in a cell, by property type. `null` means empty. Relations hold row ids. */
export type CellValue = string | number | boolean | string[] | DateValue | FileValue[] | RollupValue | FormulaResult | null;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/, { error: () => t("validation.invalidDate") });

/** Validation of a value written by a user, per property type. */
export function valueSchema(type: PropertyType): z.ZodType<CellValue> {
  switch (type) {
    // A plugin column keeps a text, which the plugin reads and writes as it likes (a number, JSON…).
    case "title":
    case "text":
    case "plugin":
      return z.string().max(20000).nullable() as z.ZodType<CellValue>;
    case "number":
    case "currency":
    case "percent":
      return z.number().finite().nullable() as z.ZodType<CellValue>;
    case "date":
      return z.object({ start: isoDate, end: isoDate.nullable().optional() }).nullable() as z.ZodType<CellValue>;
    case "select":
    case "status":
      return z.string().min(1).max(64).nullable() as z.ZodType<CellValue>;
    case "relation":
      return z.array(z.string().min(1).max(64)).max(500).nullable() as z.ZodType<CellValue>;
    case "multi_select":
    case "person":
      return z.array(z.string().min(1).max(64)).max(100).nullable() as z.ZodType<CellValue>;
    case "checkbox":
      return z.boolean().nullable() as z.ZodType<CellValue>;
    case "url":
      // Addresses that run code when clicked are refused; the interface only links the kinds it knows (see linkHref).
      return z
        .string()
        .trim()
        .max(2000)
        .refine((v) => !UNSAFE_URL.test(v.replace(/[\u0000-\u0020]/g, "")))
        .nullable() as z.ZodType<CellValue>;
    case "email":
      return z.string().trim().max(254).nullable() as z.ZodType<CellValue>;
    case "phone":
      return z.string().trim().max(50).nullable() as z.ZodType<CellValue>;
    case "file":
      return z.array(z.object({ id: z.string().uuid(), name: z.string().max(255) })).max(50).nullable() as z.ZodType<CellValue>;
    default:
      return z.never() as unknown as z.ZodType<CellValue>;
  }
}

export interface ViewColumn {
  propertyId: string;
  width?: number;
  hidden?: boolean;
  /** Table: the values go on several lines instead of being cut at the column's width. */
  wrap?: boolean;
}

export interface ViewConfig {
  /** Column order and display settings. Properties missing from the list are shown at the end. */
  columns?: ViewColumn[];
  /** Calculation shown under each column, by property id. */
  calculations?: Record<string, CalcFunction>;
  filters?: ViewFilter[];
  /** "and" (default): rows match every filter. "or": rows match at least one. */
  filterMode?: "and" | "or";
  /** Filters shown as chips above the rows, one per column: rows match all of them, and the (advanced) filters above. */
  simpleFilters?: ViewFilter[];
  /** Applied in order: the first sort decides, the next ones break ties. */
  sorts?: ViewSort[];
  /** Property whose values split the rows into groups (board columns). */
  groupBy?: string | null;
  /** Groups folded away (table) or hidden (board), by group key. */
  collapsedGroups?: string[];
  /** Calendar and timeline: the date column rows are placed on (else the first date column). */
  dateProperty?: string | null;
  /** Calendar: a month or a week at a time. */
  calendarMode?: "month" | "week";
  /** Timeline: width of a day, from days to months. */
  timelineScale?: "day" | "week" | "month";
  /** Gallery: shows the row's cover or first image at the top of its card (default true). */
  showPreview?: boolean;
  /** Gallery: how wide the cards are (default medium); there are as many in a row as fit. */
  cardSize?: "small" | "medium" | "large";
  /** Table: the "3 hidden" button at the end of the header, to show hidden columns again (default true). */
  showHiddenCount?: boolean;
  /** Table: the columns up to this one (included) stay in view when scrolling sideways. */
  frozenUntil?: string | null;
  /** The names beside the icons of the view's tools (filter, sort…), else the icons alone (default true). */
  toolLabels?: boolean;
  /** The icon of the view's tab: an emoji, an uploaded icon or a library icon; else the icon of its layout. */
  icon?: string | null;
}

export const viewConfigSchema = z
  .object({
    columns: z
      .array(z.object({ propertyId: z.string().min(1), width: z.number().int().min(60).max(1200).optional(), hidden: z.boolean().optional(), wrap: z.boolean().optional() }))
      .max(500)
      .optional(),
    calculations: z.record(z.string(), z.enum(CALC_FUNCTIONS)).optional(),
    filters: z.array(viewFilterSchema).max(50).optional(),
    filterMode: z.enum(["and", "or"]).optional(),
    simpleFilters: z.array(viewFilterSchema).max(50).optional(),
    sorts: z.array(viewSortSchema).max(20).optional(),
    groupBy: z.string().min(1).max(64).nullable().optional(),
    collapsedGroups: z.array(z.string().max(500)).max(500).optional(),
    dateProperty: z.string().min(1).max(64).nullable().optional(),
    calendarMode: z.enum(["month", "week"]).optional(),
    timelineScale: z.enum(["day", "week", "month"]).optional(),
    showPreview: z.boolean().optional(),
    cardSize: z.enum(["small", "medium", "large"]).optional(),
    showHiddenCount: z.boolean().optional(),
    toolLabels: z.boolean().optional(),
    frozenUntil: z.string().min(1).max(64).nullable().optional(),
    icon: z.string().max(64).nullable().optional(),
  })
  .passthrough();

export interface DatabaseViewInfo {
  id: string;
  name: string;
  type: ViewType;
  config: ViewConfig;
  position: number;
  /**
   * Another data source: the database this view shows, among the tabs of the one it belongs to. Left out for the
   * database's own rows. Views of a database the reader can't open are left out altogether.
   */
  source?: ViewSource;
}

/** The views of a database's own rows, without the tabs showing other data sources (whose settings name other columns). */
export const ownViews = <T extends Pick<DatabaseViewInfo, "source">>(views: T[]): T[] => views.filter((v) => !v.source);

/** The database that a view of another data source shows. */
export interface ViewSource {
  id: string;
  title: string;
  icon: string | null;
}

export interface DatabaseRow {
  id: string;
  title: string;
  icon: string | null;
  /** Values by property id, computed properties included. */
  values: Record<string, CellValue>;
  /**
   * The row's cover: the first image of the cover column (see PropertyConfig.cover), else the one set on its page,
   * else (for galleries) the first image of its content.
   */
  cover: string | null;
  coverPosition: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

export interface DatabaseData {
  id: string;
  title: string;
  icon: string | null;
  role: PageRole;
  /** Columns and views can't be changed (rows still can). */
  locked: boolean;
  properties: DatabaseProperty[];
  views: DatabaseViewInfo[];
  rows: DatabaseRow[];
  /** Names of the people referenced by person / created_by cells. */
  people: Record<string, string>;
  /** Rows referenced by relation cells, when the reader can see their database. */
  related: Record<string, RelatedRow>;
  /** For each rollup property: the property it computes, or null when unavailable. */
  rollupTargets: Record<string, DatabaseProperty | null>;
  /** Row templates, offered when adding a row. */
  templates: RowTemplate[];
  /** Template new rows start from, unless another (or a blank row) is chosen. */
  defaultTemplateId: string | null;
  /**
   * Shown in a linked view (another page): `views` are that block's own, and these say whether the reader may change
   * them (an editor of the page may, even if they can only read the database).
   */
  linked?: { pageId: string; blockId: string; canEditViews: boolean };
}

export interface RowTemplate {
  id: string;
  title: string;
  icon: string | null;
}

export interface RelatedRow {
  title: string;
  icon: string | null;
  databaseId: string;
}

/** A database the user can link to. */
export interface DatabaseSummary {
  id: string;
  title: string;
  icon: string | null;
  workspaceId: string;
}

export const createDatabaseInput = z.object({
  workspaceId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  title: z.string().max(500).default(""),
});

export const createPropertyInput = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(PROPERTY_TYPES).refine((type) => type !== "title", { error: () => t("validation.oneTitleColumn") }),
  config: propertyConfigSchema.default({}),
  /** relation: also add a matching property to the related database. */
  twoWay: z.boolean().optional(),
});

export const updatePropertyInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(PROPERTY_TYPES).optional(),
  config: propertyConfigSchema.optional(),
  position: z.number().int().min(0).optional(),
  /** Changes nothing: tells how many cells a change of type or of options would clear or convert. */
  dryRun: z.boolean().optional(),
});

/** A copy of a column: the copy's name (the client picks one that is free). */
export const duplicatePropertyInput = z.object({
  name: z.string().trim().min(1).max(100),
});

export const rowInput = z.object({
  title: z.string().max(500).optional(),
  values: z.record(z.string(), z.unknown()).default({}),
  /** New rows: the template to start from. Absent: the database's default template; null: a blank row. */
  templateId: z.string().min(1).max(64).nullable().optional(),
  /** New rows: placed right after this row (null: first). Absent: last. */
  after: z.string().min(1).max(64).nullable().optional(),
});

/**
 * One column set to the same value on several rows at once. Multi-select columns can also add options to the
 * ones each row has, or remove some. A null value (or an empty list) clears the column.
 */
export const bulkUpdateRowsInput = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(1000),
  propertyId: z.string().min(1).max(200),
  value: z.unknown(),
  mode: z.enum(["set", "add", "remove"]).default("set"),
});
export type BulkUpdateMode = z.infer<typeof bulkUpdateRowsInput>["mode"];

/** Puts a row right after another one (null: first), in the database's manual order. */
export const moveRowInput = z.object({
  after: z.string().min(1).max(64).nullable(),
});

export const updateViewInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(VIEW_TYPES).optional(),
  config: viewConfigSchema.optional(),
  position: z.number().int().min(0).optional(),
});

/** The views of a database (or of a linked view), in their new order: all of them, each once. */
export const reorderViewsInput = z.object({
  viewIds: z.array(z.string().min(1).max(64)).min(1).max(500),
});

/** Where a linked view is: the page showing the database, and its block's `linkId` there. */
export const viewOwnerSchema = z.object({ pageId: z.string().min(1).max(100), blockId: z.string().min(1).max(100) });
export type ViewOwner = z.infer<typeof viewOwnerSchema>;

export const createViewInput = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(VIEW_TYPES).default("table"),
  /** Copies the settings of another view of the same database. */
  duplicateOf: z.string().min(1).optional(),
  /** A view of a linked view: the page showing it and the block's id there. */
  owner: viewOwnerSchema.optional(),
  /** Another data source: the database this view shows (one the user can open, in the same space). */
  sourceId: z.string().min(1).max(100).optional(),
  /**
   * Another data source made for it: a new database named so, next to this one (in the page showing a linked view).
   * Not with `sourceId`.
   */
  newSource: z.object({ title: z.string().trim().max(500).default("") }).optional(),
});

const UNSAFE_URL = /^(javascript|data|vbscript|file|blob):/i;

/**
 * Where a "link" cell leads when clicked: the address itself for http(s), mailto and tel, "https://" in front of an
 * address written without a scheme, and null (shown as plain text) for anything else.
 */
export function linkHref(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v.replace(/[\u0000-\u0020]/g, ""))?.[1]?.toLowerCase();
  // "example.com:8080/x" is a host and a port, not a scheme.
  if (!scheme || /^[a-z0-9.-]+:\d+(\/|$)/i.test(v)) return `https://${v}`;
  return ["http", "https", "mailto", "tel"].includes(scheme) ? v : null;
}
