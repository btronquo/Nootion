import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  atLeast,
  VIEW_TYPES,
  type ViewType,
  COMPUTED_TYPES,
  FormulaError,
  computeCalc,
  evaluateFormula,
  formulaCalcInput,
  formulaReferences as formulaReferencesOf,
  makeDate,
  parseFormula,
  toFormulaResult,
  type FValue,
  type FPage,
  type FormulaNode,
  type FormulaResult,
  valueSchema,
  defaultStatusOptions,
  hasOptions,
  isSingleOption,
  normalizeOptions,
  coverPropertyOf,
  PEOPLE_TYPES,
  uniqueIdText,
  type CalcFunction,
  type RelatedRow,
  type RollupValue,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type RowTemplate,
  type DatabaseViewInfo,
  type PageRole,
  type PropertyConfig,
  type PropertyType,
  type SelectOption,
  type ViewOwner,
  type ViewSource,
} from "@nootion/shared";
import type { Db, DbLike } from "./db/index.js";
import { attachments, databaseProperties, databaseViews, pages, users } from "./db/schema.js";
import { HttpError } from "./http.js";
import { getPageRole } from "./permissions.js";
import type { PageMeta } from "./pages.js";
import { currentLocale, parseWrittenPeriod, t, writtenDateOrder } from "@nootion/shared";

export type PropertyRow = typeof databaseProperties.$inferSelect;

export function toProperty(p: PropertyRow): DatabaseProperty {
  return { id: p.id, name: p.name, type: p.type as PropertyType, config: p.config as PropertyConfig, position: p.position };
}

export function listProperties(db: DbLike, databaseId: string): DatabaseProperty[] {
  return db
    .select()
    .from(databaseProperties)
    .where(eq(databaseProperties.databaseId, databaseId))
    .all()
    .map(toProperty)
    .sort((a, b) => a.position - b.position);
}

const toViewInfo = (v: typeof databaseViews.$inferSelect): DatabaseViewInfo => ({
  id: v.id,
  name: v.name,
  type: (VIEW_TYPES as readonly string[]).includes(v.type) ? (v.type as ViewType) : "table",
  config: v.config,
  position: v.position,
});

/** Which views: those of the database itself (no owner), or those of a linked view. */
export const viewScope = (databaseId: string, owner?: ViewOwner | null) =>
  and(
    eq(databaseViews.databaseId, databaseId),
    owner ? and(eq(databaseViews.ownerPageId, owner.pageId), eq(databaseViews.ownerBlockId, owner.blockId)) : isNull(databaseViews.ownerBlockId),
  );

/**
 * The views of a database, or with `owner` those of one of its linked views, in their order. Views of another data
 * source come with it (`source`) when `canRead` lets the reader open that database and it is not in the trash; without
 * `canRead`, or when the reader can't, they are left out: nothing of that database shows.
 */
export function listViews(db: DbLike, databaseId: string, owner?: ViewOwner | null, canRead?: CanRead): DatabaseViewInfo[] {
  const rows = db.select().from(databaseViews).where(viewScope(databaseId, owner)).all();
  const sources = sourcesOf(db, rows, canRead);
  return rows
    .filter((v) => !v.sourceId || sources.has(v.sourceId))
    .map((v) => (v.sourceId ? { ...toViewInfo(v), source: sources.get(v.sourceId)! } : toViewInfo(v)))
    .sort((a, b) => a.position - b.position);
}

/** The other data sources of these views that the reader may see: databases out of the trash that `canRead` allows. */
function sourcesOf(db: DbLike, views: { sourceId: string | null }[], canRead?: CanRead): Map<string, ViewSource> {
  const ids = [...new Set(views.map((v) => v.sourceId).filter((id): id is string => !!id))];
  if (!ids.length || !canRead) return new Map();
  const found = db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(and(inArray(pages.id, ids), eq(pages.kind, "database"), isNull(pages.deletedAt)))
    .all();
  return new Map(found.filter((p) => canRead(p.id)).map((p) => [p.id, p]));
}

/** A view stored among the tabs of a database, with the other data source it shows, if any. */
export function getViewRow(db: DbLike, databaseId: string, viewId: string) {
  return db
    .select()
    .from(databaseViews)
    .where(and(eq(databaseViews.id, viewId), eq(databaseViews.databaseId, databaseId)))
    .get();
}

/**
 * Any view showing the rows of a database (the API and exports name views by id): its own, a linked view's, or one of
 * another database's tabs that shows it as a data source.
 */
export function findView(db: DbLike, databaseId: string, viewId: string): DatabaseViewInfo | undefined {
  const v = db.select().from(databaseViews).where(eq(databaseViews.id, viewId)).get();
  if (!v) return undefined;
  return (v.sourceId ?? v.databaseId) === databaseId ? toViewInfo(v) : undefined;
}

/**
 * The views of a linked view, made on first sight from the database's first view (its filters and sorts included):
 * a linked view starts out showing what the database shows.
 */
export function ensureLinkedViews(db: Db, databaseId: string, owner: ViewOwner, canRead?: CanRead): DatabaseViewInfo[] {
  const own = listViews(db, databaseId, owner, canRead);
  // Any view at all, even one of another data source the reader can't open: the block has its views already.
  if (own.length || db.select({ id: databaseViews.id }).from(databaseViews).where(viewScope(databaseId, owner)).get()) return own;
  // It starts from the database's first view of its own rows.
  const first = listViews(db, databaseId)[0];
  db.insert(databaseViews)
    .values({
      id: randomUUID(),
      databaseId,
      name: first?.name ?? t("view.defaultTable"),
      type: first?.type ?? "table",
      config: (first?.config ?? {}) as Record<string, unknown>,
      position: 0,
      ownerPageId: owner.pageId,
      ownerBlockId: owner.blockId,
    })
    .run();
  return listViews(db, databaseId, owner, canRead);
}

/** How long the views of a linked view stay after its block left its page (undo, the page's history). */
export const ORPHAN_VIEW_DAYS = 30;

/** Removes the views of linked views whose block left its page long ago. Returns how many. */
export function purgeOrphanViews(db: Db, now = Date.now()): number {
  return db.$client.prepare(`DELETE FROM database_views WHERE orphaned_at IS NOT NULL AND orphaned_at < ?`).run(now - ORPHAN_VIEW_DAYS * 86_400_000).changes;
}

/** Creates the page holding the database, its title column and a first table view. */
export function createDatabase(
  db: Db,
  input: { workspaceId: string; parentId: string | null; title: string; position: number; userId: string; fullWidth?: boolean },
) {
  return db.transaction((tx) => {
    const id = randomUUID();
    tx.insert(pages)
      .values({
        id,
        kind: "database",
        workspaceId: input.workspaceId,
        parentId: input.parentId,
        title: input.title,
        fullWidth: input.fullWidth ?? false,
        position: input.position,
        createdBy: input.userId,
      })
      .run();
    tx.insert(databaseProperties).values({ id: randomUUID(), databaseId: id, name: t("database.defaultTitle"), type: "title", position: 0 }).run();
    tx.insert(databaseProperties).values({ id: randomUUID(), databaseId: id, name: t("database.defaultTags"), type: "multi_select", config: { options: [] }, position: 1 }).run();
    tx.insert(databaseViews).values({ id: randomUUID(), databaseId: id, name: t("view.defaultTable"), type: "table", position: 0 }).run();
    return id;
  });
}

type RowPage = Pick<typeof pages.$inferSelect, "id" | "title" | "icon" | "props" | "cover" | "coverPosition" | "createdAt" | "updatedAt" | "createdBy" | "updatedBy" | "position">;

const rowPageColumns = { id: pages.id, title: pages.title, icon: pages.icon, props: pages.props, cover: pages.cover, coverPosition: pages.coverPosition, createdAt: pages.createdAt, updatedAt: pages.updatedAt, createdBy: pages.createdBy, updatedBy: pages.updatedBy, position: pages.position };
const liveRowOf = (databaseId: string) => and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));

/** One row of a database (not a template, not in the trash), without reading the others. */
export function getRowPage(db: DbLike, databaseId: string, rowId: string): RowPage | undefined {
  return db.select(rowPageColumns).from(pages).where(and(eq(pages.id, rowId), liveRowOf(databaseId))).get();
}

export function listRowPages(db: DbLike, databaseId: string): RowPage[] {
  return db
    .select(rowPageColumns)
    .from(pages)
    .where(liveRowOf(databaseId))
    .all()
    .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
}

export function toRow(r: RowPage, properties: DatabaseProperty[]): DatabaseRow {
  const stored = (r.props ?? {}) as Record<string, CellValue>;
  const values: Record<string, CellValue> = {};
  for (const p of properties) {
    switch (p.type) {
      case "title":
        values[p.id] = r.title;
        break;
      case "created_time":
        values[p.id] = r.createdAt.toISOString();
        break;
      case "last_edited_time":
        values[p.id] = r.updatedAt.toISOString();
        break;
      case "created_by":
        values[p.id] = r.createdBy ? [r.createdBy] : [];
        break;
      case "last_edited_by": {
        // Rows nobody changed since they were created were last edited by their author.
        const by = r.updatedBy ?? r.createdBy;
        values[p.id] = by ? [by] : [];
        break;
      }
      default:
        values[p.id] = stored[p.id] ?? null;
    }
  }
  return { id: r.id, title: r.title, icon: r.icon, values, cover: r.cover, coverPosition: r.coverPosition, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), createdBy: r.createdBy };
}

/** Names of the users referenced in person and "created by" cells. */
export function collectPeople(
  db: DbLike,
  properties: DatabaseProperty[],
  rows: DatabaseRow[],
  rollupTargets: Record<string, DatabaseProperty | null> = {},
): Record<string, string> {
  const personIds = new Set<string>();
  const isPeople = (t: PropertyType | undefined) => !!t && PEOPLE_TYPES.includes(t);
  for (const p of properties) {
    if (isPeople(p.type)) {
      for (const r of rows) for (const id of (r.values[p.id] as string[] | null) ?? []) personIds.add(id);
    } else if (p.type === "rollup" && isPeople(rollupTargets[p.id]?.type)) {
      for (const r of rows) {
        const v = r.values[p.id] as RollupValue | null;
        if (v?.kind === "list") for (const ids of v.values as string[][]) for (const id of ids) personIds.add(id);
      }
    }
  }
  const people: Record<string, string> = {};
  if (personIds.size) {
    for (const u of db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...personIds])).all()) people[u.id] = u.name;
  }
  return people;
}

/** Whether the reader may see the rows of a database (used for relations and rollups). */
export type CanRead = (databaseId: string) => boolean;

export function loadDatabase(db: Db, page: PageMeta, role: PageRole, canRead: CanRead, linked?: DatabaseData["linked"]): DatabaseData {
  const properties = listProperties(db, page.id);
  const rows = listRowPages(db, page.id).map((r) => toRow(r, properties));
  const views = linked ? ensureLinkedViews(db, page.id, linked, canRead) : listViews(db, page.id, null, canRead);
  applyPropertyCovers(db, properties, rows);
  if (views.some((v) => v.type === "gallery")) addImagePreviews(db, rows);
  const { related, rollupTargets } = enrichRows(db, properties, rows, canRead);
  const people = collectPeople(db, properties, rows, rollupTargets);
  const templates = listRowTemplates(db, page.id);
  const defaultTemplateId = templates.some((t) => t.id === page.defaultTemplateId) ? page.defaultTemplateId : null;
  return { id: page.id, title: page.title, icon: page.icon, role, locked: page.locked, properties, views, rows, people, related, rollupTargets, templates, defaultTemplateId, ...(linked ? { linked } : {}) };
}

/** Formulas that read the clock give another result as time passes. */
const READS_CLOCK = /\b(now|today)\s*\(/i;

/**
 * A short tag that changes whenever what loadDatabase answers may change: the database, its columns, views, rows and
 * row templates, the databases its relations read, the names of people, the reader's access and language. Computed
 * with a few aggregate queries (no row is loaded), so that the app's refresh every few seconds costs almost nothing
 * when nothing changed, whatever the number of rows.
 */
export function databaseVersion(db: DbLike, page: Pick<PageMeta, "id">, role: PageRole, canRead: CanRead): string {
  const parts: unknown[] = [role, currentLocale()];
  const seen = new Set<string>();
  let clock = false;
  const visit = (databaseId: string, depth: number) => {
    if (seen.has(databaseId)) return;
    seen.add(databaseId);
    parts.push(
      databaseId,
      db.get(sql`select sync_clock, updated_at, default_template_id, deleted_at, locked from pages where id = ${databaseId}`),
      // Rows (with row templates and rows in the trash): any change of a row moves its sync clock (SQLite trigger).
      db.get(sql`select count(*), total(sync_clock), max(sync_clock), max(updated_at) from pages where parent_id = ${databaseId}`),
      db.get(sql`select count(*), total(sync_clock), max(sync_clock) from database_views where database_id = ${databaseId}`),
    );
    const props = listProperties(db, databaseId);
    parts.push(props);
    for (const p of props) {
      if (p.type === "formula" && READS_CLOCK.test(p.config.expression ?? "")) clock = true;
      // Relations read the rows (and formulas) of another database, one level deep.
      if (p.type === "relation" && p.config.databaseId && depth === 0) {
        const readable = canRead(p.config.databaseId);
        parts.push(p.config.databaseId, readable);
        if (readable) visit(p.config.databaseId, depth + 1);
      }
    }
  };
  visit(page.id, 0);
  // Tabs showing other data sources: their name, icon, whether they are in the trash, and whether the reader may see them.
  for (const s of db.all<{ id: string; title: string; icon: string | null; deleted: number | null }>(
    sql`select p.id, p.title, p.icon, p.deleted_at as deleted from pages p where p.id in (select distinct source_id from database_views where database_id = ${page.id} and source_id is not null)`,
  ))
    parts.push(s, canRead(s.id));
  parts.push(db.get(sql`select count(*), group_concat(id || ':' || name) from users`));
  // Formulas reading now() or today(): a new answer every minute.
  if (clock) parts.push(Math.floor(Date.now() / 60_000));
  return `W/"${createHash("sha1").update(JSON.stringify(parts)).digest("base64url").slice(0, 22)}"`;
}

/** Row templates of a database, in the order they were made. */
export function listRowTemplates(db: DbLike, databaseId: string): RowTemplate[] {
  return db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, true), isNull(pages.deletedAt)))
    .orderBy(pages.createdAt)
    .all();
}

/** Turns the cover option off on the database's other columns: one column at most gives the rows their cover. */
export function dropOtherCovers(db: DbLike, databaseId: string, keepId: string) {
  for (const p of listProperties(db, databaseId)) {
    if (p.id === keepId || !p.config.cover) continue;
    const { cover: _drop, ...config } = p.config;
    db.update(databaseProperties).set({ config }).where(eq(databaseProperties.id, p.id)).run();
  }
}

/** Images a cover can show (the ones the server sends inline, SVG aside). */
const COVER_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

/**
 * The cover each row gets from the database's cover column (PropertyConfig.cover): the first image of its cell, by
 * row id. Only files attached to the row itself count (as a cell can only hold those), so that nothing else can be
 * shown through it; PDFs and other files are skipped. Rows whose cell has no image are left out.
 */
export function propertyCovers(db: DbLike, properties: DatabaseProperty[], rows: { id: string; values: Record<string, CellValue> }[]): Map<string, string> {
  const found = new Map<string, string>();
  const prop = coverPropertyOf(properties);
  if (!prop) return found;
  const wanted = rows
    .map((r) => ({ id: r.id, files: Array.isArray(r.values[prop.id]) ? (r.values[prop.id] as { id?: unknown }[]).map((f) => f?.id).filter((id): id is string => typeof id === "string") : [] }))
    .filter((r) => r.files.length);
  const ids = [...new Set(wanted.flatMap((r) => r.files))];
  const images = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 500) {
    for (const a of db
      .select({ id: attachments.id, pageId: attachments.pageId, mimeType: attachments.mimeType })
      .from(attachments)
      .where(inArray(attachments.id, ids.slice(i, i + 500)))
      .all())
      if (COVER_IMAGE_TYPES.has(a.mimeType)) images.set(a.id, a.pageId);
  }
  for (const r of wanted) {
    const first = r.files.find((id) => images.get(id) === r.id);
    if (first) found.set(r.id, `/api/attachments/${first}`);
  }
  return found;
}

/** Rows whose cover column holds an image show it as their cover, before the one set on their page. */
export function applyPropertyCovers(db: DbLike, properties: DatabaseProperty[], rows: DatabaseRow[]) {
  const covers = propertyCovers(db, properties, rows);
  for (const r of rows) {
    const cover = covers.get(r.id);
    if (cover) r.cover = cover;
  }
}

export interface RowPageCover {
  cover: string;
  property: { id: string; name: string };
}

/**
 * The cover a row's page shows from its database's cover column, with that column, or null (not a row, no cover
 * column, or no image in its cell): the page's own cover then shows.
 */
export function rowPageCover(db: DbLike, page: Pick<typeof pages.$inferSelect, "id" | "kind" | "parentId">): RowPageCover | null {
  if (page.kind !== "row" || !page.parentId) return null;
  const properties = listProperties(db, page.parentId);
  const prop = coverPropertyOf(properties);
  if (!prop) return null;
  const props = db.select({ props: pages.props }).from(pages).where(eq(pages.id, page.id)).get()?.props ?? {};
  const cover = propertyCovers(db, properties, [{ id: page.id, values: props as Record<string, CellValue> }]).get(page.id);
  return cover ? { cover, property: { id: prop.id, name: prop.name } } : null;
}

/** Rows without a cover show the first image of their content on gallery cards. */
function addImagePreviews(db: DbLike, rows: DatabaseRow[]) {
  const missing = rows.filter((r) => !r.cover);
  if (!missing.length) return;
  const found = db
    .select({
      id: pages.id,
      src: sql<string | null>`(select j.value from json_tree(${pages.contentJson}) j where j.key = 'src' and j.type = 'text' and j.path like '%.attrs' limit 1)`,
    })
    .from(pages)
    .where(inArray(pages.id, missing.map((r) => r.id)))
    .all();
  const byId = new Map(found.map((f) => [f.id, f.src]));
  for (const r of missing) r.cover = byId.get(r.id) ?? null;
}

/**
 * Fills relation and rollup cells. Relations keep only live rows of databases the reader can see;
 * rollups follow a relation and compute a property of the related rows.
 */
export function enrichRows(db: DbLike, properties: DatabaseProperty[], rows: DatabaseRow[], canRead: CanRead) {
  const related: Record<string, RelatedRow> = {};
  // Related rows with their columns, so that formulas can read them: current.prop("Price").
  const relatedRows = new Map<string, RelatedRowData>();
  const rollupTargets: Record<string, DatabaseProperty | null> = {};
  const targetCache = new Map<string, { properties: DatabaseProperty[]; rows: Map<string, DatabaseRow> } | null>();
  const target = (databaseId: string) => {
    if (!targetCache.has(databaseId)) {
      const isDatabase = db.select({ id: pages.id }).from(pages).where(and(eq(pages.id, databaseId), eq(pages.kind, "database"), isNull(pages.deletedAt))).get();
      if (!isDatabase || !canRead(databaseId)) targetCache.set(databaseId, null);
      else {
        const props = listProperties(db, databaseId);
        const targetRows = listRowPages(db, databaseId).map((r) => toRow(r, props));
        // Formulas of the related rows, so rollups can use them (without their own relations).
        computeFormulas(db, props, targetRows, {}, {});
        targetCache.set(databaseId, { properties: props, rows: new Map(targetRows.map((r) => [r.id, r])) });
      }
    }
    return targetCache.get(databaseId)!;
  };

  for (const prop of properties) {
    if (prop.type !== "relation") continue;
    const t = prop.config.databaseId ? target(prop.config.databaseId) : null;
    for (const row of rows) {
      const ids = (row.values[prop.id] as string[] | null) ?? [];
      const live = t ? ids.filter((id) => t.rows.has(id)) : [];
      row.values[prop.id] = live.length ? live : null;
      for (const id of live) {
        const r = t!.rows.get(id)!;
        related[id] = { title: r.title, icon: r.icon, databaseId: prop.config.databaseId! };
        relatedRows.set(id, { row: r, properties: t!.properties });
      }
    }
  }

  for (const prop of properties) {
    if (prop.type !== "rollup") continue;
    const relation = properties.find((p) => p.id === prop.config.relationPropertyId && p.type === "relation");
    const t = relation?.config.databaseId ? target(relation.config.databaseId) : null;
    const targetProp = t?.properties.find((p) => p.id === prop.config.targetPropertyId && p.type !== "rollup" && p.type !== "relation") ?? null;
    const fn = prop.config.rollupFunction as CalcFunction | "show_original" | undefined;
    rollupTargets[prop.id] = targetProp;
    for (const row of rows) {
      if (!relation || !t || !targetProp || !fn) {
        row.values[prop.id] = null;
        continue;
      }
      const values = ((row.values[relation.id] as string[] | null) ?? []).map((id) => t.rows.get(id)!.values[targetProp.id] ?? null);
      let value: RollupValue | null;
      if (fn === "show_original") {
        const shown = values.filter((v) => v !== null && !(Array.isArray(v) && v.length === 0));
        value = shown.length ? { kind: "list", values: shown } : null;
      } else if (targetProp.type === "formula") {
        const input = formulaCalcInput(values);
        value = computeCalc(fn, input.values, input.type);
      } else value = computeCalc(fn, values, targetProp.type);
      row.values[prop.id] = value;
    }
  }
  computeFormulas(db, properties, rows, related, rollupTargets, relatedRows);
  return { related, rollupTargets };
}

interface RelatedRowData {
  row: DatabaseRow;
  properties: DatabaseProperty[];
}

interface FormulaContext {
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
  relatedRows: Map<string, RelatedRowData>;
  userName: (id: string) => string;
}

/** A related row as formulas see it: its title, and its columns through prop(). */
function relatedPage(id: string, ctx: FormulaContext): FPage {
  const data = ctx.relatedRows.get(id);
  const title = data?.row.title ?? ctx.related[id]?.title ?? "";
  // The related row's own relations and rollups are not followed (one level only).
  const inner: FormulaContext = { ...ctx, rollupTargets: {}, relatedRows: new Map() };
  return {
    page: id,
    title,
    prop: (name) => {
      if (!data) return null;
      const p = data.properties.find((x) => x.name === name);
      if (!p) throw new FormulaError(t("formula.error.unknownColumn", { name }));
      if (p.type === "title") return data.row.title || null;
      return toFormulaValue(p, data.row.values[p.id] ?? null, inner);
    },
  };
}

/** Value of a cell as formulas see it: numbers, texts, booleans, dates, lists. */
function toFormulaValue(prop: DatabaseProperty, value: CellValue, ctx: FormulaContext): FValue {
  if (value === null || value === undefined) return prop.type === "checkbox" ? false : null;
  switch (prop.type) {
    case "number":
    case "currency":
    case "percent":
      return value as number;
    case "checkbox":
      return value === true;
    case "date": {
      const d = value as { start: string; end?: string | null };
      return makeDate(d.start, d.end);
    }
    case "created_time":
    case "last_edited_time":
      return makeDate(value as string);
    case "select":
    case "status":
      return prop.config.options?.find((o) => o.id === value)?.name ?? null;
    case "multi_select":
      return (value as string[]).map((id) => prop.config.options?.find((o) => o.id === id)?.name ?? "").filter(Boolean);
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[]).map(ctx.userName);
    case "unique_id":
      return prop.config.prefix ? uniqueIdText(prop, value) : (value as number);
    case "file":
      return (value as { name: string }[]).map((f) => f.name);
    case "relation":
      return (value as string[]).map((id) => relatedPage(id, ctx));
    case "rollup": {
      const r = value as RollupValue;
      if (r.kind === "list") {
        const target = ctx.rollupTargets[prop.id];
        return target ? r.values.map((v) => toFormulaValue(target, v, ctx)) : [];
      }
      return r.kind === "date" ? makeDate(r.value) : r.value;
    }
    case "formula": {
      const f = value as FormulaResult;
      if (f.kind === "error") throw new FormulaError(t("formula.error.columnInError", { name: prop.name }));
      if (f.kind === "date") return makeDate(f.value);
      return f.value;
    }
    default:
      return String(value);
  }
}

/** A formula column that has no expression yet: its cells stay empty. */
class EmptyFormula extends Error {}

const parsedFormulas = new Map<string, FormulaNode | FormulaError>();
function parseCached(expression: string): FormulaNode {
  let parsed = parsedFormulas.get(expression);
  if (!parsed) {
    try {
      parsed = parseFormula(expression);
    } catch (e) {
      parsed = e instanceof FormulaError ? e : new FormulaError(String(e));
    }
    if (parsedFormulas.size > 1000) parsedFormulas.clear();
    parsedFormulas.set(expression, parsed);
  }
  if (parsed instanceof FormulaError) throw parsed;
  return parsed;
}

/** Fills formula cells. Formulas may read other formulas; loops are reported as errors. */
export function computeFormulas(
  db: DbLike,
  properties: DatabaseProperty[],
  rows: DatabaseRow[],
  related: Record<string, RelatedRow>,
  rollupTargets: Record<string, DatabaseProperty | null>,
  relatedRows: Map<string, RelatedRowData> = new Map(),
) {
  const formulas = properties.filter((p) => p.type === "formula");
  if (!formulas.length) return;
  const byName = new Map(properties.map((p) => [p.name, p]));
  let names: Map<string, string> | null = null;
  const userName = (id: string) => {
    names ??= new Map(db.select({ id: users.id, name: users.name }).from(users).all().map((u) => [u.id, u.name]));
    return names.get(id) ?? "";
  };
  const ctx: FormulaContext = { related, rollupTargets, relatedRows, userName };

  for (const row of rows) {
    const done = new Map<string, FormulaResult | null>();
    const visiting = new Set<string>();
    const compute = (prop: DatabaseProperty): FormulaResult | null => {
      if (done.has(prop.id)) return done.get(prop.id)!;
      if (visiting.has(prop.id)) throw new FormulaError(t("formula.error.circular"));
      visiting.add(prop.id);
      let result: FormulaResult | null = null;
      try {
        if (!prop.config.expression?.trim()) throw new EmptyFormula();
        const node = parseCached(prop.config.expression ?? "");
        result = toFormulaResult(
          evaluateFormula(node, (name) => {
            const p = byName.get(name);
            if (!p) throw new FormulaError(t("formula.error.unknownColumn", { name }));
            if (p.type === "title") return row.title || null;
            if (p.type === "formula") {
              const r = compute(p);
              return r ? toFormulaValue(p, r, ctx) : null;
            }
            return toFormulaValue(p, row.values[p.id] ?? null, ctx);
          }, { rowId: row.id }),
        );
      } catch (e) {
        if (e instanceof FormulaError) result = { kind: "error", value: e.message };
        else if (!(e instanceof EmptyFormula)) throw e;
      }
      visiting.delete(prop.id);
      done.set(prop.id, result);
      return result;
    };
    for (const f of formulas) row.values[f.id] = compute(f);
  }
}

/** Checks a formula when it is saved: syntax, known columns, no loop through other formulas. */
export function checkFormula(properties: DatabaseProperty[], propId: string | null, expression: string) {
  let node: FormulaNode;
  try {
    node = parseFormula(expression);
  } catch (e) {
    if (e instanceof FormulaError) throw new HttpError(400, "bad_formula", e.message);
    throw e;
  }
  const byName = new Map(properties.map((p) => [p.name, p]));
  const seen = new Set<string>();
  const visit = (n: FormulaNode, path: string[]) => {
    for (const name of formulaReferencesOf(n)) {
      const p = byName.get(name);
      if (!p) throw new HttpError(400, "bad_formula", t("formula.error.unknownColumn", { name }));
      if (p.type !== "formula") continue;
      if (p.id === propId || path.includes(p.id)) {
        throw new HttpError(400, "bad_formula", t("formula.error.selfReference"));
      }
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      try {
        visit(parseFormula(p.config.expression ?? ""), [...path, p.id]);
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
      }
    }
  };
  visit(node, propId ? [propId] : []);
}

/**
 * Checks values sent for a row and returns those to store. Throws 400 on anything invalid:
 * unknown or computed column, wrong type, unknown option, unknown person, file of another page.
 */
export function validateValues(db: DbLike, properties: DatabaseProperty[], rowId: string | null, input: Record<string, unknown>) {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const out: Record<string, CellValue> = {};
  let title: string | undefined;
  for (const [propId, raw] of Object.entries(input)) {
    const prop = byId.get(propId);
    if (!prop) throw new HttpError(400, "unknown_property", t("error.unknownProperty"));
    if (COMPUTED_TYPES.includes(prop.type)) throw new HttpError(400, "computed_property", t("error.computedProperty", { name: prop.name }));
    const parsed = valueSchema(prop.type).safeParse(raw);
    if (!parsed.success) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
    let value = parsed.data;
    if (typeof value === "string" && value === "" && prop.type !== "title") value = null;
    if (Array.isArray(value) && value.length === 0) value = null;

    if (prop.type === "title") {
      title = (value as string | null) ?? "";
      continue;
    }
    if (isSingleOption(prop.type) && value !== null && !(prop.config.options ?? []).some((o) => o.id === value)) {
      throw new HttpError(400, "unknown_option", t("error.unknownOption", { name: prop.name }));
    }
    if (prop.type === "multi_select" && value !== null) {
      const ids = new Set((prop.config.options ?? []).map((o) => o.id));
      if ((value as string[]).some((v) => !ids.has(v))) throw new HttpError(400, "unknown_option", t("error.unknownOption", { name: prop.name }));
      value = [...new Set(value as string[])];
    }
    if (prop.type === "person" && value !== null) {
      const ids = [...new Set(value as string[])];
      const found = db.select({ id: users.id }).from(users).where(inArray(users.id, ids)).all();
      if (found.length !== ids.length) throw new HttpError(400, "unknown_user", t("error.unknownPerson", { name: prop.name }));
      value = ids;
    }
    if (prop.type === "relation" && value !== null) {
      const ids = [...new Set(value as string[])];
      const found = prop.config.databaseId
        ? db
            .select({ id: pages.id })
            .from(pages)
            .where(and(inArray(pages.id, ids), eq(pages.parentId, prop.config.databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
            .all()
        : [];
      if (found.length !== ids.length) throw new HttpError(400, "unknown_row", t("error.unknownRow", { name: prop.name }));
      value = ids;
    }
    if (prop.type === "file" && value !== null) {
      const files = value as { id: string; name: string }[];
      const owned = rowId
        ? db
            .select({ id: attachments.id })
            .from(attachments)
            .where(and(eq(attachments.pageId, rowId), inArray(attachments.id, files.map((f) => f.id))))
            .all()
        : [];
      if (owned.length !== new Set(files.map((f) => f.id)).size) throw new HttpError(400, "unknown_file", t("error.unknownFile"));
    }
    out[propId] = value;
  }
  return { values: out, title };
}

// --- Changing a column's type -------------------------------------------------------------

export const TRUE_WORDS = new Set(["oui", "yes", "true", "vrai", "ja", "wahr", "sí", "si", "verdadero", "vero", "1", "x", "✓", "✔"]);

export function parseNumber(s: string): number | null {
  const cleaned = s.replace(/[\s €$£%]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Text shown for a value; used as the pivot when converting between types. */
export function valueToText(value: CellValue, prop: DatabaseProperty): string {
  if (value === null || value === undefined) return "";
  const opts = new Map((prop.config.options ?? []).map((o) => [o.id, o.name]));
  switch (prop.type) {
    case "select":
    case "status":
      return opts.get(value as string) ?? "";
    case "multi_select":
      return (value as string[]).map((v) => opts.get(v) ?? "").filter(Boolean).join(", ");
    case "date": {
      const d = value as { start: string; end?: string | null };
      return d.end ? `${d.start} → ${d.end}` : d.start;
    }
    case "checkbox":
      return value ? t("common.yes") : "";
    case "unique_id":
      return uniqueIdText(prop, value);
    case "last_edited_by":
      return "";
    case "file":
      return (value as { name: string }[]).map((f) => f.name).join(", ");
    case "person":
      return "";
    default:
      return String(value);
  }
}

/**
 * Converts every row's value when a column changes type, the way a spreadsheet would:
 * through the displayed text. Text becoming a select creates one option per distinct value.
 */
export function convertColumn(rowValues: CellValue[], from: DatabaseProperty, toType: PropertyType, toConfig: PropertyConfig) {
  const texts = rowValues.map((v) => valueToText(v, from));
  const config: PropertyConfig = { ...toConfig };
  if (hasOptions(toType)) {
    // Between option columns, the options carry over (ids, colors, statuses' categories).
    // Otherwise a status column starts with its usual options, which values then match by name.
    const options: SelectOption[] = hasOptions(from.type)
      ? [...(from.config.options ?? [])]
      : [...(config.options ?? (toType === "status" ? defaultStatusOptions() : []))];
    const byName = new Map(options.map((o) => [o.name.toLowerCase(), o]));
    const colors = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
    const ensure = (name: string) => {
      const key = name.toLowerCase();
      let o = byName.get(key);
      if (!o) {
        o = { id: randomUUID().slice(0, 8), name: name.slice(0, 100), color: colors[options.length % colors.length] };
        options.push(o);
        byName.set(key, o);
      }
      return o.id;
    };
    const values = texts.map((t) => {
      const parts = (toType === "multi_select" ? t.split(",") : [t]).map((p) => p.trim()).filter(Boolean);
      if (!parts.length) return null;
      return toType === "multi_select" ? [...new Set(parts.map(ensure))] : ensure(parts[0]);
    });
    config.options = normalizeOptions(toType, options);
    return { values: values as CellValue[], config };
  }
  // "03/04/2026" is read the way the column's other dates show it is written.
  const order = toType === "date" ? writtenDateOrder(texts) : "dmy";
  const values = texts.map((t, i): CellValue => {
    if (!t) return null;
    switch (toType) {
      case "text":
      case "url":
      case "email":
      case "phone":
        return t;
      case "number":
      case "currency":
      case "percent":
        return typeof rowValues[i] === "number" ? (rowValues[i] as number) : parseNumber(t);
      case "checkbox":
        return TRUE_WORDS.has(t.trim().toLowerCase()) || rowValues[i] === true;
      case "date":
        // A period keeps its end, as when importing.
        return parseWrittenPeriod(t, order);
      default:
        return null;
    }
  });
  return { values, config };
}

/**
 * Numbers the rows of a database's ID columns that have no number yet, after the highest one given so far
 * (rows in the trash count, so a number is never given twice), in the rows' order. Returns how many were numbered.
 */
export function assignUniqueIds(db: DbLike, databaseId: string): number {
  const props = listProperties(db, databaseId).filter((p) => p.type === "unique_id");
  if (!props.length) return 0;
  const rows = db
    .select({ id: pages.id, props: pages.props, position: pages.position, createdAt: pages.createdAt, deletedAt: pages.deletedAt })
    .from(pages)
    .where(and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, false)))
    .all()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.position - b.position);
  const changed = new Map<string, Record<string, unknown>>();
  for (const p of props) {
    let next = Math.max(0, ...rows.map((r) => (typeof r.props?.[p.id] === "number" ? (r.props[p.id] as number) : 0))) + 1;
    for (const r of rows) {
      if (r.deletedAt || typeof r.props?.[p.id] === "number") continue;
      const values = changed.get(r.id) ?? { ...(r.props ?? {}) };
      values[p.id] = next++;
      changed.set(r.id, values);
      r.props = values;
    }
  }
  for (const [id, values] of changed) db.update(pages).set({ props: values }).where(eq(pages.id, id)).run();
  return changed.size;
}

/** The settings a new column starts with; a currency column takes its creator's currency (My account). */
export function defaultConfig(type: PropertyType, currency = "EUR"): PropertyConfig {
  switch (type) {
    case "select":
    case "multi_select":
      return { options: [] };
    case "status":
      return { options: defaultStatusOptions() };
    case "currency":
      return { currency, decimals: 2 };
    case "percent":
      return { decimals: 0 };
    default:
      return {};
  }
}

/**
 * Keeps a two-way relation consistent: rows added to (or removed from) a relation cell get this row
 * added to (or removed from) the matching cell on their side.
 */
export function syncTwin(db: DbLike, prop: DatabaseProperty, rowId: string, before: string[], after: string[]) {
  const twin = prop.config.twinPropertyId;
  if (!twin) return;
  const added = after.filter((id) => !before.includes(id));
  const removed = before.filter((id) => !after.includes(id));
  for (const id of [...added, ...removed]) {
    const r = db.select({ props: pages.props }).from(pages).where(eq(pages.id, id)).get();
    if (!r) continue;
    const props = { ...(r.props ?? {}) } as Record<string, CellValue>;
    const current = (props[twin] as string[] | null) ?? [];
    const next = added.includes(id) ? [...new Set([...current, rowId])] : current.filter((x) => x !== rowId);
    if (next.length) props[twin] = next;
    else delete props[twin];
    db.update(pages).set({ props, updatedAt: new Date() }).where(eq(pages.id, id)).run();
  }
}

/** Relations and rollups only read databases the user can see. */
export const canReadAs =
  (db: Db, userId: string): CanRead =>
  (databaseId) =>
    atLeast(getPageRole(db, userId, databaseId), "viewer");

/**
 * Computes an expression as a formula column of a row would (its columns, relations and rollups included), or with no
 * columns at all when there is no row. Throws FormulaError when the expression is wrong or fails.
 */
export function evaluateExpression(db: Db, expression: string, row: { databaseId: string; id: string } | null, canRead: CanRead): FormulaResult | null {
  const node = parseCached(expression);
  if (!row) {
    return toFormulaResult(
      evaluateFormula(node, (name) => {
        throw new FormulaError(t("formula.error.unknownColumn", { name }));
      }),
    );
  }
  const properties = listProperties(db, row.databaseId);
  const page = getRowPage(db, row.databaseId, row.id);
  if (!page) throw new FormulaError(t("button.noRow"));
  // A formula column for the time of the computation, filled like the others.
  const id = `expression-${randomUUID()}`;
  const temporary: DatabaseProperty = { id, name: id, type: "formula", config: { expression }, position: properties.length };
  const rows = [toRow(page, properties)];
  enrichRows(db, [...properties, temporary], rows, canRead);
  const result = (rows[0]!.values[id] as FormulaResult | null) ?? null;
  if (result?.kind === "error") throw new FormulaError(result.value);
  return result;
}
