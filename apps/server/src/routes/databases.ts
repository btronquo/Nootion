import { createHash, randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  createDatabaseInput,
  createPropertyInput,
  duplicatePropertyInput,
  COMPUTED_TYPES,
  rowInput,
  bulkUpdateRowsInput,
  moveRowInput,
  updatePropertyInput,
  updateViewInput,
  reorderViewsInput,
  createViewInput,
  STRUCTURAL_TYPES,
  renameFormulaReference,
  atLeast,
  type CellValue,
  type DatabaseProperty,
  type DatabaseSummary,
  type PropertyConfig,
  type PropertyType,
  applyView,
  viewFilterSchema,
  viewSortSchema,
  hasOptions,
  isSingleOption,
  normalizeOptions,
  viewOwnerSchema,
  type DatabaseData,
  type ViewOwner,
  isEmptyCell,
} from "@nootion/shared";
import { and, eq, inArray, isNull, max } from "drizzle-orm";
import { databaseProperties, databaseViews, pages } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, requirePageRole, requireWorkspaceRole } from "../permissions.js";
import { nextPosition } from "../pages.js";
import { copyTree, copyTreeWithProps } from "../templates.js";
import { readContent, writeContent, type ProseMirrorNode } from "../collab.js";
import { recordAgentVersion } from "../history.js";
import { API_MARKDOWN, checkContent, parseMarkdown } from "../markdown-in.js";
import {
  collectPeople,
  convertColumn,
  assignUniqueIds,
  createDatabase,
  defaultConfig,
  checkFormula,
  enrichRows,
  listProperties,
  listRowPages,
  findView,
  getViewRow,
  listViews,
  viewScope,
  listRowTemplates,
  loadDatabase,
  syncTwin,
  toRow,
  validateValues,
  canReadAs,
  databaseVersion,
  applyPropertyCovers,
  dropOtherCovers,
} from "../databases.js";
import type { PageRole } from "@nootion/shared";
import type { Db, DbLike } from "../db/index.js";
import { databaseCsv, databaseJson, safeName } from "../export.js";
import { IMPORT_MAX_ROWS, parseCsv, planImport } from "../import.js";
import { t } from "@nootion/shared";
import { fromAutomation, rowSnapshot } from "../automations.js";
import { assertUnlocked } from "../locks.js";
import { dropCopiedBlockIds } from "../block-links.js";
import { checkRoleLinks, keepOneParent, roleTwin, setStructure, shiftDependents } from "../subitems.js";

/** Content-Disposition header of a download, with a non-ASCII-safe file name. */
export function attachmentHeader(filename: string) {
  return `attachment; filename="${filename.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function requireDatabase(db: Db, userId: string, id: string, min: PageRole, opts: { structure?: boolean } = {}) {
  const access = requirePageRole(db, userId, id, min);
  if (access.page.kind !== "database") throw notFound();
  // Columns, views and row templates of a locked database stay as they are (its rows can still be filled in).
  if (opts.structure) assertUnlocked(access.page);
  return access;
}

/** The linked view a view belongs to, if any. */
const ownerOf = (v: { ownerPageId: string | null; ownerBlockId: string | null } | undefined): ViewOwner | null =>
  v?.ownerPageId && v.ownerBlockId ? { pageId: v.ownerPageId, blockId: v.ownerBlockId } : null;

/**
 * Who may change views: the database's editors; for a linked view, also the editors of the page showing it, as long as
 * they can read the database (filtering rows one can read changes nothing for others).
 */
function requireViewEditor(db: Db, userId: string, databaseId: string, owner: ViewOwner | null) {
  if (!owner) return requireDatabase(db, userId, databaseId, "editor", { structure: true });
  const access = requireDatabase(db, userId, databaseId, "viewer");
  // They belong to the page showing them: its lock counts, not the database's.
  const host = atLeast(access.role, "editor") ? requirePageRole(db, userId, owner.pageId, "viewer") : requirePageRole(db, userId, owner.pageId, "editor");
  assertUnlocked(host.page);
  return access;
}

function requireRow(db: Db, userId: string, databaseId: string, rowId: string, min: PageRole) {
  const access = requirePageRole(db, userId, rowId, min);
  if (access.page.kind !== "row" || access.page.parentId !== databaseId) throw notFound();
  return access;
}


/** Checks the settings of a rollup against the columns of its database. */
function checkRollupConfig(db: Db, properties: DatabaseProperty[], config: PropertyConfig) {
  if (!config.relationPropertyId) return;
  const relation = properties.find((p) => p.id === config.relationPropertyId);
  if (relation?.type !== "relation") throw new HttpError(400, "bad_rollup", t("error.rollupRelation"));
  if (config.targetPropertyId) {
    const target = listProperties(db, relation.config.databaseId!).find((p) => p.id === config.targetPropertyId);
    if (!target || target.type === "rollup" || target.type === "relation") {
      throw new HttpError(400, "bad_rollup", t("error.rollupProperty"));
    }
  }
}

/** A column named by its id or, for API users, by its name (any case). */
function findProperty(properties: DatabaseProperty[], key: string): DatabaseProperty | undefined {
  return properties.find((p) => p.id === key) ?? properties.find((p) => p.name.toLowerCase() === key.toLowerCase());
}

/** Cell values keyed by column names and with option names, as scripts write them, turned into ids. */
function valuesByIds(properties: DatabaseProperty[], values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const prop = findProperty(properties, key);
    if (!prop) {
      out[key] = value;
      continue;
    }
    const option = (v: unknown) =>
      typeof v === "string" ? (prop.config.options?.find((o) => o.id === v) ?? prop.config.options?.find((o) => o.name.toLowerCase() === v.toLowerCase()))?.id ?? v : v;
    out[prop.id] = isSingleOption(prop.type) ? option(value) : prop.type === "multi_select" && Array.isArray(value) ? value.map(option) : value;
  }
  return out;
}

const queryInput = z.object({
  viewId: z.string().min(1).optional(),
  filters: z.array(viewFilterSchema.extend({ propertyId: z.string().min(1).max(200) })).max(50).optional(),
  filterMode: z.enum(["and", "or"]).optional(),
  sorts: z.array(viewSortSchema.extend({ propertyId: z.string().min(1).max(200) })).max(20).optional(),
  limit: z.number().int().min(1).max(1000).default(100),
  cursor: z.string().regex(/^\d+$/).optional(),
});

/** A body with nothing written in it: no blocks, or only empty lines. */
function isEmptyDoc(doc: ProseMirrorNode): boolean {
  return (doc.content ?? []).every((n) => n.type === "paragraph" && !n.content?.length);
}

/** After a row's links were written: a row given as a sub-item leaves its previous parent. */
function afterRoleLinks(tx: DbLike, properties: DatabaseProperty[], rowId: string, values: Record<string, CellValue>, before: Record<string, CellValue> = {}) {
  const children = properties.find((p) => p.type === "relation" && p.config.role === "children");
  if (!children || !(children.id in values)) return;
  const list = (v: CellValue | undefined) => (Array.isArray(v) ? (v as string[]) : []);
  keepOneParent(tx, properties, rowId, list(before[children.id]), list(values[children.id]));
}

export const databaseRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** Relation cells being written need access to the related database (edit access when it is two-way). */
  const checkRelationAccess = (userId: string, properties: DatabaseProperty[], values: Record<string, unknown>) => {
    for (const p of properties) {
      if (p.type !== "relation" || !(p.id in values) || !p.config.databaseId) continue;
      requireDatabase(db, userId, p.config.databaseId, p.config.twinPropertyId ? "editor" : "viewer");
    }
  };

  /**
   * A copied row (duplicate, row template) keeps its two-way links only to databases the user may edit: the linked rows
   * get the copy in their cell too, a change they couldn't make themselves.
   */
  const dropUnreachableTwins = (userId: string, properties: DatabaseProperty[], props: Record<string, CellValue>) => {
    let changed = false;
    for (const p of properties) {
      if (p.type !== "relation" || !p.config.twinPropertyId || !p.config.databaseId || !(p.id in props)) continue;
      if (atLeast(getPageRole(db, userId, p.config.databaseId), "editor")) continue;
      delete props[p.id];
      changed = true;
    }
    return changed;
  };

  /** A row as the client shows it, with the relation titles it references. */
  const rowResponse = (userId: string, databaseId: string, rowId: string) => {
    const properties = listProperties(db, databaseId);
    // Read on its own: listRowPages leaves out row templates, which are edited like rows.
    const row = toRow(db.select().from(pages).where(eq(pages.id, rowId)).get()!, properties);
    applyPropertyCovers(db, properties, [row]);
    const { related, rollupTargets } = enrichRows(db, properties, [row], canReadAs(db, userId));
    // Names of the people in its cells: someone just added would otherwise show without a name until a reload.
    return { row, related, people: collectPeople(db, properties, [row], rollupTargets) };
  };

  // Databases the user can link to from a relation.
  app.get("/", async (req) => {
    const user = requireUser(req);
    const canRead = canReadAs(db, user.id);
    const list: DatabaseSummary[] = db
      .select({
        id: pages.id,
        title: pages.title,
        icon: pages.icon,
        workspaceId: pages.workspaceId,
      })
      .from(pages)
      .where(and(eq(pages.kind, "database"), isNull(pages.deletedAt)))
      .all()
      .filter((d) => canRead(d.id));
    return { databases: list };
  });

  app.post("/", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createDatabaseInput, req.body);
    if (input.parentId) {
      const { page: parent } = requirePageRole(db, user.id, input.parentId, "editor");
      if (parent.workspaceId !== input.workspaceId) throw notFound();
      if (parent.kind === "database") throw new HttpError(400, "database_parent", t("error.databaseInDatabase"));
    } else {
      requireWorkspaceRole(db, user.id, input.workspaceId, CAN_CREATE_ROOT_PAGES);
    }
    const id = createDatabase(db, {
      ...input,
      position: nextPosition(db, input.workspaceId, input.parentId),
      userId: user.id,
      fullWidth: user.fullWidthPages,
    });
    const { page, role } = requireDatabase(db, user.id, id, "viewer");
    // Rows added another way (synced from a device, moved in…) get their number when the database is read.
    assignUniqueIds(db, page.id);
    return { database: loadDatabase(db, page, role, canReadAs(db, user.id)) };
  });

  // `page` and `block`: shown in a linked view, with that block's own views.
  app.get<{ Params: { id: string }; Querystring: { page?: string; block?: string } }>("/:id", async (req, reply) => {
    const user = requireUser(req);
    const { page, role } = requireDatabase(db, user.id, req.params.id, "viewer");
    const canRead = canReadAs(db, user.id);
    let linked: DatabaseData["linked"];
    if (req.query.page && req.query.block) {
      const owner = parseBody(viewOwnerSchema, { pageId: req.query.page, blockId: req.query.block });
      const host = requirePageRole(db, user.id, owner.pageId, "viewer");
      linked = { ...owner, canEditViews: (atLeast(role, "editor") || atLeast(host.role, "editor")) && !host.page.locked };
    }
    // The app asks again every few seconds: answered "not modified" in a few queries while nothing changed.
    let version = databaseVersion(db, page, role, canRead);
    if (linked) version = `${version.slice(0, -1)}:${createHash("sha1").update(JSON.stringify(linked)).digest("base64url").slice(0, 10)}"`;
    reply.header("etag", version).header("cache-control", "private, no-cache");
    if (req.headers["if-none-match"] === version) return reply.code(304).send();
    return { database: loadDatabase(db, page, role, canRead, linked) };
  });

  // Rows filtered and sorted (by a view's settings, or by the ones given), a page at a time. For the API.
  app.post<{ Params: { id: string } }>("/:id/query", async (req) => {
    const user = requireUser(req);
    const input = parseBody(queryInput, req.body ?? {});
    const { page } = requireDatabase(db, user.id, req.params.id, "viewer");
    const canRead = canReadAs(db, user.id);
    const properties = listProperties(db, page.id);
    const view = input.viewId ? findView(db, page.id, input.viewId) : undefined;
    if (input.viewId && !view) throw notFound();
    const idOf = (key: string) => {
      const prop = findProperty(properties, key);
      if (!prop) throw new HttpError(400, "unknown_property", t("error.unknownColumnName", { name: key }));
      return prop.id;
    };
    // Options may be named too ("Done" for its id).
    const filters =
      input.filters?.map((f) => {
        const propertyId = idOf(f.propertyId);
        const multi = properties.find((p) => p.id === propertyId)?.type === "multi_select";
        const named = typeof f.value === "string" ? valuesByIds(properties, { [propertyId]: multi ? [f.value] : f.value })[propertyId] : f.value;
        const value = multi && Array.isArray(named) ? named[0] : named;
        return { ...f, propertyId, value: value as typeof f.value };
      }) ?? view?.config.filters;
    const sorts = input.sorts?.map((s) => ({ ...s, propertyId: idOf(s.propertyId) })) ?? view?.config.sorts;
    const all = listRowPages(db, page.id).map((r) => toRow(r, properties));
    const { related, rollupTargets } = enrichRows(db, properties, all, canRead);
    const people = collectPeople(db, properties, all, rollupTargets);
    const rows = applyView({ properties, rows: all, people, related, rollupTargets, me: user.id }, {
      filters,
      filterMode: input.filterMode ?? view?.config.filterMode,
      // Filters sent with the query replace the view's, chips included.
      simpleFilters: input.filters ? undefined : view?.config.simpleFilters,
      sorts,
    });
    const start = Number(input.cursor ?? 0);
    const slice = rows.slice(start, start + input.limit);
    applyPropertyCovers(db, properties, slice);
    const next = start + input.limit < rows.length ? String(start + input.limit) : null;
    return { properties, rows: slice, total: rows.length, nextCursor: next, people, related };
  });

  // --- Columns ---

  app.post<{ Params: { id: string } }>("/:id/properties", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createPropertyInput, req.body);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const config: PropertyConfig = {
      ...defaultConfig(input.type, user.defaultCurrency),
      ...input.config,
    };
    delete config.twinPropertyId;
    // Sub-items and dependencies are turned on with PUT /:id/structure.
    delete config.role;
    delete config.shiftDependents;
    if (config.options) config.options = normalizeOptions(input.type, config.options);
    let twin: { databaseId: string; id: string } | null = null;
    if (input.type === "relation") {
      if (!config.databaseId) throw new HttpError(400, "relation_target", t("error.relationTarget"));
      // Linking needs to see the other database; a two-way link also adds a column there.
      requireDatabase(db, user.id, config.databaseId, input.twoWay ? "editor" : "viewer", { structure: input.twoWay });
      if (input.twoWay) twin = { databaseId: config.databaseId, id: randomUUID() };
    } else {
      delete config.databaseId;
    }
    if (input.type === "plugin") {
      if (!config.plugin || !app.plugins.propertyType(config.plugin.id, config.plugin.type)) throw new HttpError(400, "plugin_type", t("error.pluginType"));
    } else {
      delete config.plugin;
    }
    // Only a file column gives rows their cover (see PropertyConfig.cover).
    if (input.type !== "file" || !config.cover) delete config.cover;
    if (input.type === "rollup") checkRollupConfig(db, listProperties(db, req.params.id), config);
    if (input.type === "formula" && config.expression?.trim()) checkFormula(listProperties(db, req.params.id), null, config.expression);
    const nextPos = (databaseId: string) =>
      (db
        .select({ max: max(databaseProperties.position) })
        .from(databaseProperties)
        .where(eq(databaseProperties.databaseId, databaseId))
        .get()?.max ?? -1) + 1;
    const id = randomUUID();
    db.transaction((tx) => {
      tx.insert(databaseProperties)
        .values({
          id,
          databaseId: req.params.id,
          name: input.name,
          type: input.type,
          config: input.type === "relation" ? { ...config, twinPropertyId: twin?.id ?? null } : config,
          position: nextPos(req.params.id),
        })
        .run();
      if (config.cover) dropOtherCovers(tx, req.params.id, id);
      if (twin) {
        tx.insert(databaseProperties)
          .values({
            id: twin.id,
            databaseId: twin.databaseId,
            name: (database.title || t("common.untitled")).slice(0, 100),
            type: "relation",
            config: { databaseId: req.params.id, twinPropertyId: id },
            position: nextPos(twin.databaseId),
          })
          .run();
      }
    });
    if (input.type === "unique_id") assignUniqueIds(db, req.params.id);
    return {
      property: listProperties(db, req.params.id).find((p) => p.id === id),
    };
  });

  app.patch<{ Params: { id: string; propId: string } }>("/:id/properties/:propId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(updatePropertyInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const prop = properties.find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    if (input.type && input.type !== prop.type && (prop.type === "title" || input.type === "title")) {
      throw new HttpError(400, "title_type", t("error.titleType"));
    }
    if (input.type && input.type !== prop.type && (STRUCTURAL_TYPES.includes(prop.type) || STRUCTURAL_TYPES.includes(input.type))) {
      throw new HttpError(400, "structural_type", t("error.structuralType"));
    }
    if (input.config && prop.type === "relation") {
      // The related database and the twin column are fixed once created.
      input.config = {
        ...input.config,
        databaseId: prop.config.databaseId,
        twinPropertyId: prop.config.twinPropertyId ?? null,
        role: prop.config.role,
        // Only the rows a row blocks can move with it.
        shiftDependents: prop.config.role === "blocks" ? input.config.shiftDependents : undefined,
      };
      if (!input.config.role) delete input.config.role;
      if (input.config.shiftDependents === undefined) delete input.config.shiftDependents;
    }
    // So is a plugin column's type.
    if (input.config && prop.type === "plugin") input.config = { ...input.config, plugin: prop.config.plugin };
    if (input.config && prop.type === "rollup") checkRollupConfig(db, properties, input.config);
    if (input.config?.expression?.trim() && prop.type === "formula" && input.config.expression !== prop.config.expression) {
      checkFormula(properties, prop.id, input.config.expression);
    }

    // A dry run counts the cells the change would clear or convert, and writes nothing.
    const impact = { cleared: 0, converted: 0 };
    const isEmpty = (v: CellValue | undefined) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    const count = (before: CellValue | undefined, after: CellValue | undefined) => {
      if (isEmpty(before) || JSON.stringify(before) === JSON.stringify(after)) return;
      if (isEmpty(after)) impact.cleared++;
      else impact.converted++;
    };
    db.transaction((tx) => {
      const rows = listRowPages(tx, req.params.id);
      const set: Partial<typeof databaseProperties.$inferInsert> = {};
      if (input.name && input.name !== prop.name) {
        set.name = input.name;
        // Formulas refer to columns by name: follow the rename.
        for (const f of properties) {
          if (f.type !== "formula" || !f.config.expression || f.id === prop.id) continue;
          const expression = renameFormulaReference(f.config.expression, prop.name, input.name);
          if (expression !== f.config.expression && !input.dryRun) tx.update(databaseProperties).set({ config: { ...f.config, expression } }).where(eq(databaseProperties.id, f.id)).run();
        }
      }
      if (input.position !== undefined) set.position = input.position;

      if (input.type && input.type !== prop.type) {
        // Re-type every value, then store the new type and its (possibly generated) options.
        const current = rows.map((r) => toRow(r, properties).values[prop.id]);
        const target = input.type as PropertyType;
        const { values, config } = convertColumn(current, prop, target, {
          ...defaultConfig(target, user.defaultCurrency),
          ...(input.config ?? {}),
        });
        rows.forEach((r, i) => {
          const props = { ...(r.props ?? {}) } as Record<string, CellValue>;
          const before = props[prop.id];
          if (values[i] === null || ["created_time", "last_edited_time", "created_by", "last_edited_by", "unique_id"].includes(target)) delete props[prop.id];
          else props[prop.id] = values[i];
          count(before, props[prop.id]);
          if (!input.dryRun) tx.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
        });
        set.type = target;
        set.config = config;
        if (target !== "file") delete set.config.cover;
      } else if (input.config) {
        set.config = input.config.options ? { ...input.config, options: normalizeOptions(prop.type, input.config.options) } : { ...input.config };
        if (prop.type !== "file" || !set.config.cover) delete set.config.cover;
        // Removing select options clears the cells that used them.
        if (hasOptions(prop.type) && input.config.options) {
          const kept = new Set(input.config.options.map((o) => o.id));
          for (const r of rows) {
            const props = { ...(r.props ?? {}) } as Record<string, CellValue>;
            const v = props[prop.id];
            if (v == null) continue;
            const next = isSingleOption(prop.type) ? (kept.has(v as string) ? v : null) : (v as string[]).filter((x) => kept.has(x));
            if (JSON.stringify(next) === JSON.stringify(v)) continue;
            if (next === null || (Array.isArray(next) && next.length === 0)) delete props[prop.id];
            else props[prop.id] = next;
            // A multi-select cell that keeps some of its options is changed, not cleared.
            count(v, props[prop.id]);
            if (!input.dryRun) tx.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
          }
        }
      }
      if (Object.keys(set).length && !input.dryRun) {
        tx.update(databaseProperties).set(set).where(eq(databaseProperties.id, prop.id)).run();
        // One column at most gives the rows their cover: turning it on for this one turns it off for the others.
        if ((set.config as PropertyConfig | undefined)?.cover) dropOtherCovers(tx, req.params.id, prop.id);
      }
    });
    if (input.dryRun) return { dryRun: true, rows: listRowPages(db, req.params.id).length, ...impact };
    if (input.type === "unique_id") assignUniqueIds(db, req.params.id);
    return {
      property: listProperties(db, req.params.id).find((p) => p.id === prop.id),
    };
  });

  /**
   * A copy of a column, with its settings and its values, put right after it. A relation's copy is one-way (its twin
   * stays with the original), and the copy of a sub-items or dependencies column is a plain relation.
   */
  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/duplicate", async (req) => {
    const user = requireUser(req);
    const input = parseBody(duplicatePropertyInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const prop = properties.find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    if (prop.type === "title") throw new HttpError(400, "title_duplicate", t("error.titleDuplicate"));
    const config: PropertyConfig = structuredClone(prop.config);
    // The copy doesn't take over the rows' covers.
    delete config.cover;
    delete config.twinPropertyId;
    delete config.role;
    delete config.shiftDependents;
    if (prop.type === "relation") config.twinPropertyId = null;
    // Values that the server works out (unique ids are given again below) are not copied.
    const copies = !COMPUTED_TYPES.includes(prop.type) && prop.type !== "unique_id";
    const id = randomUUID();
    db.transaction((tx) => {
      // Right after the original: the columns after it move one place on.
      for (const p of properties) {
        if (p.position > prop.position)
          tx.update(databaseProperties)
            .set({ position: p.position + 1 })
            .where(eq(databaseProperties.id, p.id))
            .run();
      }
      tx.insert(databaseProperties)
        .values({ id, databaseId: req.params.id, name: input.name, type: prop.type, config, position: prop.position + 1 })
        .run();
      if (!copies) return;
      for (const r of listRowPages(tx, req.params.id)) {
        const value = r.props?.[prop.id];
        if (value === undefined || value === null) continue;
        tx.update(pages)
          .set({ props: { ...r.props, [id]: structuredClone(value) } })
          .where(eq(pages.id, r.id))
          .run();
      }
    });
    if (prop.type === "unique_id") assignUniqueIds(db, req.params.id);
    return { property: listProperties(db, req.params.id).find((p) => p.id === id) };
  });

  // `?dryRun=true` deletes nothing: it tells how many rows have a value the deletion would erase.
  app.delete<{ Params: { id: string; propId: string }; Querystring: { dryRun?: string } }>("/:id/properties/:propId", async (req) => {
    const user = requireUser(req);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const prop = properties.find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    if (prop.type === "title") throw new HttpError(400, "title_delete", t("error.titleDelete"));
    // The columns of sub-items and dependencies go in pairs: deleting one turns the option off.
    const pair = roleTwin(properties, prop);
    if (req.query.dryRun === "true" || req.query.dryRun === "1") {
      const filled = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
      const rows = listRowPages(db, req.params.id);
      return {
        dryRun: true,
        rows: rows.length,
        cleared: rows.filter((r) => filled(r.props?.[prop.id]) || (pair && filled(r.props?.[pair.id]))).length,
        ...(pair ? { alsoDeletes: { id: pair.id, name: pair.name } } : {}),
      };
    }
    db.transaction((tx) => {
      for (const r of listRowPages(tx, req.params.id)) {
        if (!r.props || !(prop.id in r.props || (pair && pair.id in r.props))) continue;
        const { [prop.id]: _removed, ...rest } = r.props;
        if (pair) delete rest[pair.id];
        tx.update(pages).set({ props: rest }).where(eq(pages.id, r.id)).run();
      }
      tx.delete(databaseProperties).where(eq(databaseProperties.id, prop.id)).run();
      if (pair) tx.delete(databaseProperties).where(eq(databaseProperties.id, pair.id)).run();
      // The other side of a two-way relation stays, as a one-way relation.
      else if (prop.type === "relation" && prop.config.twinPropertyId) {
        const twin = tx.select().from(databaseProperties).where(eq(databaseProperties.id, prop.config.twinPropertyId)).get();
        if (twin)
          tx.update(databaseProperties)
            .set({ config: { ...twin.config, twinPropertyId: null } })
            .where(eq(databaseProperties.id, twin.id))
            .run();
      }
    });
    return { ok: true };
  });

  // Turns sub-items (a parent and its sub-items) or dependencies (blocked by / blocking) on or off.
  app.put<{ Params: { id: string } }>("/:id/structure", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ subItems: z.boolean().optional(), dependencies: z.boolean().optional() }), req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    db.transaction((tx) => {
      if (input.subItems !== undefined) setStructure(tx, req.params.id, "subItems", input.subItems);
      if (input.dependencies !== undefined) setStructure(tx, req.params.id, "dependencies", input.dependencies);
    });
    return { properties: listProperties(db, req.params.id) };
  });

  // --- Rows ---

  /** Renumbers the rows of a database so that `rowId` comes right after `after` (null: first). */
  function placeRow(tx: DbLike, databaseId: string, rowId: string, after: string | null) {
    const rows = tx
      .select({ id: pages.id, position: pages.position, createdAt: pages.createdAt })
      .from(pages)
      .where(and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
      .all()
      .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
    const moved = rows.find((r) => r.id === rowId);
    if (!moved) throw notFound();
    const others = rows.filter((r) => r.id !== rowId);
    const at = after === null ? 0 : others.findIndex((r) => r.id === after) + 1;
    if (after !== null && at === 0) throw new HttpError(400, "unknown_row", t("error.rowNotInDatabase"));
    others.splice(at, 0, moved);
    others.forEach((r, i) => {
      if (r.position !== i) tx.update(pages).set({ position: i }).where(eq(pages.id, r.id)).run();
    });
  }

  app.post<{ Params: { id: string } }>("/:id/rows", async (req) => {
    const user = requireUser(req);
    const input = parseBody(rowInput, req.body);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor");
    const properties = listProperties(db, database.id);
    input.values = valuesByIds(properties, input.values);
    checkRelationAccess(user.id, properties, input.values);
    const { values, title } = validateValues(db, properties, null, input.values);
    checkRoleLinks(db, database.id, properties, null, values);
    // The row's page content, given at once through the API: Markdown, or `content` as the editor's JSON. Checked
    // before the row is made, so that bad content creates nothing.
    const { markdown, content } = (req.body as { markdown?: unknown; content?: unknown } | null) ?? {};
    let doc: ProseMirrorNode | null = null;
    if (typeof markdown === "string" && markdown.trim()) doc = parseMarkdown(markdown.slice(0, 2_000_000), API_MARKDOWN);
    else if (content !== undefined && content !== null) {
      try {
        doc = checkContent(content, user.id);
      } catch (e) {
        throw new HttpError(400, "bad_content", t("error.badContent", { reason: (e as Error).message }));
      }
    }
    const position = nextPosition(db, database.workspaceId, database.id);
    // Without a choice, new rows start from the database's default template.
    const templateId = input.templateId === undefined ? database.defaultTemplateId : input.templateId;
    const template = templateId ? listRowTemplates(db, database.id).find((tpl) => tpl.id === templateId) : undefined;
    if (input.templateId && !template) throw notFound();
    let id: string = randomUUID();
    if (template) {
      id = await copyTree(db, app.collab, app.config.dataDir, template.id, { workspaceId: database.workspaceId, parentId: database.id, position, userId: user.id });
    }
    db.transaction((tx) => {
      if (template) {
        const copy = tx.select({ props: pages.props, title: pages.title }).from(pages).where(eq(pages.id, id)).get()!;
        const props = { ...(copy.props ?? {}) } as Record<string, CellValue>;
        dropUnreachableTwins(user.id, properties, props);
        for (const [k, v] of Object.entries(values)) {
          if (v === null) delete props[k];
          else props[k] = v;
        }
        tx.update(pages)
          .set({ props, title: title ?? input.title ?? copy.title })
          .where(eq(pages.id, id))
          .run();
        for (const p of properties) if (p.type === "relation" && props[p.id]) syncTwin(tx, p, id, [], props[p.id] as string[]);
        afterRoleLinks(tx, properties, id, props);
        return;
      }
      tx.insert(pages)
        .values({
          id,
          kind: "row",
          workspaceId: database.workspaceId,
          parentId: database.id,
          title: title ?? input.title ?? "",
          props: values,
          fullWidth: user.fullWidthPages,
          position,
          createdBy: user.id,
        })
        .run();
      for (const p of properties) if (p.type === "relation" && values[p.id]) syncTwin(tx, p, id, [], values[p.id] as string[]);
      afterRoleLinks(tx, properties, id, values);
    });
    if (input.after !== undefined) db.transaction((tx) => placeRow(tx, database.id, id, input.after ?? null));
    assignUniqueIds(db, database.id);
    if (doc) {
      // Blocks given with the id of a block elsewhere are copies: links to that block still lead to it.
      await writeContent(app.collab, db, id, dropCopiedBlockIds(db, app.collab, doc, id));
      recordAgentVersion(db, id, readContent(app.collab, db, id), user.id);
    }
    if (!fromAutomation(req)) {
      const after = rowSnapshot(db, database.id, id);
      if (after) await app.automations.rowChanged({ databaseId: database.id, rowId: id, before: null, after });
    }
    return rowResponse(user.id, database.id, id);
  });

  // --- Row templates ---

  // A new, empty template; it is then edited like a row.
  app.post<{ Params: { id: string } }>("/:id/templates", async (req) => {
    const user = requireUser(req);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const id = randomUUID();
    db.insert(pages)
      .values({ id, kind: "row", template: true, workspaceId: database.workspaceId, parentId: database.id, title: "", props: {}, createdBy: user.id })
      .run();
    return { template: { id, title: "", icon: null } };
  });

  app.put<{ Params: { id: string } }>("/:id/default-template", async (req) => {
    const user = requireUser(req);
    const { templateId } = parseBody(z.object({ templateId: z.string().min(1).nullable() }), req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    if (templateId && !listRowTemplates(db, req.params.id).some((tpl) => tpl.id === templateId)) throw notFound();
    db.update(pages).set({ defaultTemplateId: templateId }).where(eq(pages.id, req.params.id)).run();
    return { ok: true };
  });

  /**
   * Applies a row template to existing rows (one opened, or several selected). The template's content and subpages
   * are added to each row: in place of an empty body, or after the content already there, which is never removed.
   * Its cells fill only the row's empty cells, and the row keeps its own title, icon and cover when it has them.
   * Rows the user can't edit, and locked rows, are left as they are and counted as skipped.
   */
  app.post<{ Params: { id: string } }>("/:id/rows/apply-template", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ templateId: z.string().min(1), rowIds: z.array(z.string().min(1)).min(1).max(1000) }), req.body);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "viewer");
    const template = listRowTemplates(db, database.id).find((tpl) => tpl.id === input.templateId);
    if (!template) throw notFound();
    const properties = listProperties(db, database.id);
    // Computed cells and sub-items stay the row's own (a sub-item has one parent: it isn't moved to every row).
    const fillable = properties.filter((p) => !COMPUTED_TYPES.includes(p.type) && p.config.role !== "children");
    let applied = 0;
    let skipped = 0;
    for (const rowId of [...new Set(input.rowIds)]) {
      const role = getPageRole(db, user.id, rowId);
      const row = db.select().from(pages).where(eq(pages.id, rowId)).get();
      if (!row || row.kind !== "row" || row.parentId !== database.id || row.template || row.deletedAt || !atLeast(role, "editor") || row.locked) {
        skipped++;
        continue;
      }
      const append = !isEmptyDoc(readContent(app.collab, db, rowId));
      const before = rowSnapshot(db, database.id, rowId);
      const { props: fromTemplate } = await copyTreeWithProps(
        db,
        app.collab,
        app.config.dataDir,
        template.id,
        { workspaceId: row.workspaceId, parentId: row.id, position: 0, userId: user.id },
        { pageId: row.id, title: row.title, icon: row.icon, cover: row.cover, append },
      );
      db.transaction((tx) => {
        const current = { ...((tx.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props ?? {}) as Record<string, CellValue>) };
        const filled: Record<string, CellValue> = {};
        for (const p of fillable) {
          const value = fromTemplate[p.id] as CellValue | undefined;
          if (isEmptyCell(value) || !isEmptyCell(current[p.id])) continue;
          filled[p.id] = value!;
        }
        dropUnreachableTwins(user.id, properties, filled);
        tx.update(pages)
          .set({ props: { ...current, ...filled }, updatedAt: new Date(), updatedBy: user.id })
          .where(eq(pages.id, rowId))
          .run();
        for (const p of properties) if (p.type === "relation" && Array.isArray(filled[p.id])) syncTwin(tx, p, rowId, [], filled[p.id] as string[]);
        afterRoleLinks(tx, properties, rowId, filled, current);
      });
      applied++;
      if (!fromAutomation(req)) {
        const after = rowSnapshot(db, database.id, rowId);
        if (before && after) await app.automations.rowChanged({ databaseId: database.id, rowId, before, after });
      }
    }
    if (!applied && skipped) throw new HttpError(403, "cannot_apply_template", t("error.templateRowsReadOnly"));
    return { applied, skipped };
  });

  app.get<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId", async (req) => {
    const user = requireUser(req);
    // Reading a row only needs access to the row (it may have been shared on its own).
    const { role } = requireRow(db, user.id, req.params.id, req.params.rowId, "viewer");
    const properties = listProperties(db, req.params.id);
    const row = db.select().from(pages).where(eq(pages.id, req.params.rowId)).get()!;
    const data = toRow(row, properties);
    applyPropertyCovers(db, properties, [data]);
    const { related, rollupTargets } = enrichRows(db, properties, [data], canReadAs(db, user.id));
    return {
      properties,
      row: data,
      role,
      people: collectPeople(db, properties, [data], rollupTargets),
      related,
      rollupTargets,
    };
  });

  /**
   * Writes checked cell values to a row (and its title), with what follows: two-way relations, sub-items and the
   * rows waiting on its dates. Returns the row before and after, for the automations.
   */
  const writeRow = (
    userId: string,
    databaseId: string,
    rowId: string,
    properties: DatabaseProperty[],
    values: Record<string, CellValue>,
    title: string | undefined,
    inputTitle?: string,
  ) => {
    const snapshot = rowSnapshot(db, databaseId, rowId);
    db.transaction((tx) => {
      const current = tx.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()!;
      const before = { ...(current.props ?? {}) } as Record<string, CellValue>;
      const props = { ...before };
      for (const [k, v] of Object.entries(values)) {
        if (v === null) delete props[k];
        else props[k] = v;
      }
      const newTitle = title ?? inputTitle;
      tx.update(pages)
        .set({
          props,
          updatedAt: new Date(),
          updatedBy: userId,
          ...(newTitle !== undefined ? { title: newTitle } : {}),
        })
        .where(eq(pages.id, rowId))
        .run();
      for (const p of properties) {
        if (p.type === "relation" && p.id in values)
          syncTwin(tx, p, rowId, (before[p.id] as string[] | null) ?? [], (props[p.id] as string[] | null) ?? []);
      }
      afterRoleLinks(tx, properties, rowId, values, before);
      // Rows waiting on this one follow its dates, when the database asks for it.
      shiftDependents(tx, databaseId, properties, rowId, before, props);
    });
    return { before: snapshot, after: rowSnapshot(db, databaseId, rowId) };
  };

  app.patch<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(rowInput, req.body);
    const { page: row } = requireRow(db, user.id, req.params.id, req.params.rowId, "editor");
    // A row locked on its own keeps its cells too.
    assertUnlocked(row);
    const properties = listProperties(db, req.params.id);
    input.values = valuesByIds(properties, input.values);
    checkRelationAccess(user.id, properties, input.values);
    const { values, title } = validateValues(db, properties, req.params.rowId, input.values);
    checkRoleLinks(db, req.params.id, properties, req.params.rowId, values);
    const { before, after } = writeRow(user.id, req.params.id, req.params.rowId, properties, values, title, input.title);
    if (before && after && !fromAutomation(req)) await app.automations.rowChanged({ databaseId: req.params.id, rowId: req.params.rowId, before, after });
    return rowResponse(user.id, req.params.id, req.params.rowId);
  });

  // The same value in one column of several rows (the rows selected in a view). Every row is checked before any is
  // changed: one the user can't edit, or locked, changes none.
  app.post<{ Params: { id: string } }>("/:id/rows/update", async (req) => {
    const user = requireUser(req);
    const input = parseBody(bulkUpdateRowsInput, req.body);
    const ids = [...new Set(input.ids)];
    for (const id of ids) assertUnlocked(requireRow(db, user.id, req.params.id, id, "editor").page);
    const properties = listProperties(db, req.params.id);
    const prop = findProperty(properties, input.propertyId);
    if (!prop) throw new HttpError(400, "unknown_property", t("error.unknownProperty"));
    // Titles stay each row's own; files belong to the row they were uploaded to (they can only be cleared).
    if (prop.type === "title" || (prop.type === "file" && input.value != null)) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
    // Lists (options, rows of a relation, people) can also have values added to or removed from each row's own.
    const list = prop.type === "multi_select" || prop.type === "relation" || prop.type === "person";
    if (input.mode !== "set" && !list) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
    const raw = list && typeof input.value === "string" ? [input.value] : (input.value ?? null);
    const given = valuesByIds(properties, { [prop.id]: raw })[prop.id];
    checkRelationAccess(user.id, properties, { [prop.id]: given });
    // Each row's new value: the one given, or (a list) its own values with the given ones added or removed.
    const planned = ids.map((rowId) => {
      let value = given;
      if (input.mode !== "set") {
        const props = (db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props ?? {}) as Record<string, CellValue>;
        const own = Array.isArray(props[prop.id]) ? (props[prop.id] as string[]) : [];
        const picked = Array.isArray(given) ? (given as string[]) : [];
        value = input.mode === "add" ? [...own, ...picked.filter((o) => !own.includes(o))] : own.filter((o) => !picked.includes(o));
      }
      const { values, title } = validateValues(db, properties, rowId, { [prop.id]: value });
      checkRoleLinks(db, req.params.id, properties, rowId, values);
      return { rowId, values, title };
    });
    const changes = planned.map((p) => ({ rowId: p.rowId, ...writeRow(user.id, req.params.id, p.rowId, properties, p.values, p.title) }));
    if (!fromAutomation(req)) {
      for (const c of changes) if (c.before && c.after) await app.automations.rowChanged({ databaseId: req.params.id, rowId: c.rowId, before: c.before, after: c.after });
    }
    return { ok: true, updated: changes.length };
  });

  // Copies a row (cells, content, subpages, files) right after it, as Notion does.
  app.post<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId/duplicate", async (req) => {
    const user = requireUser(req);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor");
    requireRow(db, user.id, database.id, req.params.rowId, "viewer");
    const source = db.select({ template: pages.template }).from(pages).where(eq(pages.id, req.params.rowId)).get();
    if (!source || source.template) throw notFound();
    const properties = listProperties(db, database.id);
    const id = await copyTree(db, app.collab, app.config.dataDir, req.params.rowId, {
      workspaceId: database.workspaceId,
      parentId: database.id,
      position: nextPosition(db, database.workspaceId, database.id),
      userId: user.id,
    });
    db.transaction((tx) => {
      const props = (tx.select({ props: pages.props }).from(pages).where(eq(pages.id, id)).get()?.props ?? {}) as Record<string, CellValue>;
      // The copy gets a number of its own.
      // Sub-items stay with their parent: the copy has none.
      const ids = properties.filter((p) => (p.type === "unique_id" || p.config.role === "children") && p.id in props);
      for (const p of ids) delete props[p.id];
      if (dropUnreachableTwins(user.id, properties, props) || ids.length) tx.update(pages).set({ props }).where(eq(pages.id, id)).run();
      // Two-way relations: the linked rows point to the copy too.
      for (const p of properties) if (p.type === "relation" && Array.isArray(props[p.id]) && (props[p.id] as string[]).length) syncTwin(tx, p, id, [], props[p.id] as string[]);
      placeRow(tx, database.id, id, req.params.rowId);
    });
    assignUniqueIds(db, database.id);
    if (!fromAutomation(req)) {
      const after = rowSnapshot(db, database.id, id);
      if (after) await app.automations.rowChanged({ databaseId: database.id, rowId: id, before: null, after });
    }
    return rowResponse(user.id, database.id, id);
  });

  // Changes the manual order of the rows (used by views without a sort).
  app.post<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId/move", async (req) => {
    const user = requireUser(req);
    const { after } = parseBody(moveRowInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor");
    requireRow(db, user.id, req.params.id, req.params.rowId, "editor");
    db.transaction((tx) => placeRow(tx, req.params.id, req.params.rowId, after));
    return { ok: true };
  });

  // Moves rows to the trash (they can be restored from there like any page).
  app.post<{ Params: { id: string } }>("/:id/rows/delete", async (req) => {
    const user = requireUser(req);
    const { ids } = parseBody(z.object({ ids: z.array(z.string()).min(1).max(1000) }), req.body);
    for (const id of ids) requireRow(db, user.id, req.params.id, id, "editor");
    db.update(pages)
      .set({ deletedAt: new Date(), deletedBy: user.id })
      .where(and(inArray(pages.id, ids), eq(pages.parentId, req.params.id)))
      .run();
    return { ok: true };
  });

  // --- Views ---

  app.patch<{ Params: { id: string; viewId: string } }>("/:id/views/:viewId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(updateViewInput, req.body);
    const view = getViewRow(db, req.params.id, req.params.viewId);
    requireViewEditor(db, user.id, req.params.id, ownerOf(view));
    // A tab of another data source is nobody's business but the readers of that database.
    if (!view || (view.sourceId && !canReadAs(db, user.id)(view.sourceId))) throw notFound();
    db.update(databaseViews)
      .set({
        ...(input.name ? { name: input.name } : {}),
        ...(input.type ? { type: input.type } : {}),
        ...(input.config ? { config: input.config } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
      })
      .where(eq(databaseViews.id, view.id))
      .run();
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/:id/views", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createViewInput, req.body);
    const owner = input.owner ?? null;
    const { page: host } = requireViewEditor(db, user.id, req.params.id, owner);
    let config: Record<string, unknown> = {};
    let sourceId: string | null = null;
    if (input.duplicateOf) {
      // Any view of the database (a linked view may start from one of the original's), or one of these tabs.
      const copied = getViewRow(db, req.params.id, input.duplicateOf);
      if (!copied || (copied.sourceId && !canReadAs(db, user.id)(copied.sourceId))) throw notFound();
      config = copied.config as Record<string, unknown>;
      sourceId = copied.sourceId;
    }
    if (input.newSource) {
      // A new database, where the tabs are: next to this one, or in the page showing the linked view.
      const parentId = owner ? owner.pageId : host.parentId;
      if (parentId) {
        const { page: parent } = requirePageRole(db, user.id, parentId, "editor");
        if (parent.workspaceId !== host.workspaceId || parent.kind === "database") throw new HttpError(400, "view_source", t("error.viewSource"));
      } else {
        requireWorkspaceRole(db, user.id, host.workspaceId, CAN_CREATE_ROOT_PAGES);
      }
      sourceId = createDatabase(db, {
        workspaceId: host.workspaceId,
        parentId,
        title: input.newSource.title,
        position: nextPosition(db, host.workspaceId, parentId),
        userId: user.id,
        fullWidth: user.fullWidthPages,
      });
      config = {};
    } else if (input.sourceId && input.sourceId !== req.params.id) {
      // Another data source: a database the user can open, out of the trash, in the same space.
      const { page: source } = requireDatabase(db, user.id, input.sourceId, "viewer");
      if (source.deletedAt || source.workspaceId !== host.workspaceId) throw new HttpError(400, "view_source", t("error.viewSource"));
      if (sourceId !== source.id) config = {};
      sourceId = source.id;
    } else if (input.sourceId) {
      // The database's own rows: a copy of another source's view keeps nothing of it.
      if (sourceId) config = {};
      sourceId = null;
    }
    const last = db.select({ p: max(databaseViews.position) }).from(databaseViews).where(viewScope(req.params.id, owner)).get();
    const view = { id: randomUUID(), databaseId: req.params.id, name: input.name, type: input.type, config, position: (last?.p ?? -1) + 1 };
    db.insert(databaseViews)
      .values({ ...view, sourceId, ownerPageId: owner?.pageId ?? null, ownerBlockId: owner?.blockId ?? null })
      .run();
    const created = listViews(db, req.params.id, owner, canReadAs(db, user.id)).find((v) => v.id === view.id);
    return { view: created ?? { id: view.id, name: view.name, type: view.type, config: view.config, position: view.position } };
  });

  app.delete<{ Params: { id: string; viewId: string } }>("/:id/views/:viewId", async (req) => {
    const user = requireUser(req);
    const view = getViewRow(db, req.params.id, req.params.viewId);
    const owner = ownerOf(view);
    requireViewEditor(db, user.id, req.params.id, owner);
    if (!view) throw notFound();
    // The tabs keep at least one view of the database's own rows.
    if (!view.sourceId) {
      const own = db.select({ id: databaseViews.id, sourceId: databaseViews.sourceId }).from(databaseViews).where(viewScope(req.params.id, owner)).all();
      if (own.filter((v) => !v.sourceId).length === 1) throw new HttpError(400, "last_view", t("error.lastView"));
    }
    db.delete(databaseViews).where(eq(databaseViews.id, req.params.viewId)).run();
    return { ok: true };
  });

  // Puts the view tabs in a new order (dragged in the tab bar): the views of the database, or of one linked view.
  // Tabs of other data sources that this person can't open aren't theirs to place: they keep their order, at the end.
  app.put<{ Params: { id: string } }>("/:id/views/order", async (req) => {
    const user = requireUser(req);
    const input = parseBody(reorderViewsInput, req.body);
    const first = getViewRow(db, req.params.id, input.viewIds[0]!);
    const owner = ownerOf(first);
    requireViewEditor(db, user.id, req.params.id, owner);
    if (!first) throw notFound();
    const shown = listViews(db, req.params.id, owner, canReadAs(db, user.id)).map((v) => v.id);
    const given = new Set(input.viewIds);
    if (given.size !== input.viewIds.length || given.size !== shown.length || shown.some((id) => !given.has(id)))
      throw new HttpError(400, "view_order", t("error.viewOrder"));
    const unseen = listViews(db, req.params.id, owner, () => true)
      .map((v) => v.id)
      .filter((id) => !given.has(id));
    const all = db.select({ id: databaseViews.id, position: databaseViews.position }).from(databaseViews).where(viewScope(req.params.id, owner)).all();
    // Views of a source in the trash too (they come back with it).
    const rest = all
      .filter((v) => !given.has(v.id) && !unseen.includes(v.id))
      .sort((a, b) => a.position - b.position)
      .map((v) => v.id);
    db.transaction((tx) => {
      [...input.viewIds, ...unseen, ...rest].forEach((id, position) => tx.update(databaseViews).set({ position }).where(eq(databaseViews.id, id)).run());
    });
    return { ok: true };
  });

  // --- Export / import ---

  app.get<{ Params: { id: string }; Querystring: { viewId?: string; format?: string; sep?: string } }>("/:id/export", async (req, reply) => {
    const user = requireUser(req);
    const { page, role } = requireDatabase(db, user.id, req.params.id, "viewer");
    const data = loadDatabase(db, page, role, canReadAs(db, user.id));
    // A linked view's view is exported as well.
    const extra = req.query.viewId && !data.views.some((v) => v.id === req.query.viewId) ? findView(db, page.id, req.query.viewId) : undefined;
    if (extra) data.views.push(extra);
    const name = safeName(page.title);
    if (req.query.format === "json") {
      return reply
        .header("content-type", "application/json; charset=utf-8")
        .header("content-disposition", attachmentHeader(`${name}.json`))
        .send(JSON.stringify(databaseJson(data, req.query.viewId), null, 2));
    }
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", attachmentHeader(`${name}.csv`))
      .send(databaseCsv(data, req.query.viewId, req.query.sep === "semicolon" ? ";" : ","));
  });

  app.post<{ Params: { id: string } }>("/:id/import", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ csv: z.string().min(1), createColumns: z.boolean().default(true) }), req.body);
    // An import may add columns and options: not into a locked database.
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const csv = parseCsv(input.csv);
    if (csv.length < 2) throw new HttpError(400, "empty_csv", t("error.emptyCsv"));
    if (csv.length - 1 > IMPORT_MAX_ROWS) throw new HttpError(400, "too_many_rows", t("error.tooManyRows", { max: IMPORT_MAX_ROWS }));
    const properties = listProperties(db, database.id);
    const plan = planImport(db, properties, csv, {
      createColumns: input.createColumns,
      canLink: (p) => atLeast(getPageRole(db, user.id, p.config.databaseId!), p.config.twinPropertyId ? "editor" : "viewer"),
    });
    db.transaction((tx) => {
      let position = (tx.select({ max: max(databaseProperties.position) }).from(databaseProperties).where(eq(databaseProperties.databaseId, database.id)).get()?.max ?? -1) + 1;
      const newIds = new Map<string, string>();
      for (const c of plan.newColumns) {
        const id = randomUUID();
        newIds.set(`new:${c.index}`, id);
        tx.insert(databaseProperties).values({ id, databaseId: database.id, name: c.name, type: c.type, config: c.config, position: position++ }).run();
      }
      for (const [propId, options] of plan.options) {
        const prop = properties.find((p) => p.id === propId)!;
        tx.update(databaseProperties).set({ config: { ...prop.config, options } }).where(eq(databaseProperties.id, propId)).run();
      }
      let rowPosition = nextPosition(db, database.workspaceId, database.id);
      for (const row of plan.rows) {
        const values = Object.fromEntries(Object.entries(row.values).map(([k, v]) => [newIds.get(k) ?? k, v]));
        const id = randomUUID();
        tx.insert(pages)
          .values({ id, kind: "row", workspaceId: database.workspaceId, parentId: database.id, title: row.title, props: values, position: rowPosition++, createdBy: user.id })
          .run();
        for (const p of properties) if (p.type === "relation" && values[p.id]) syncTwin(tx, p, id, [], values[p.id] as string[]);
      }
    });
    assignUniqueIds(db, database.id);
    return { imported: plan.rows.length, createdColumns: plan.newColumns.map((c) => c.name), ignoredColumns: plan.ignored };
  });
};
