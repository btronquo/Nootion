import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BulkUpdateMode, CellValue, DatabaseData, DatabaseProperty, DatabaseRow, DatabaseSummary, PropertyConfig, PropertyType, RelatedRow, ViewConfig, ViewType, DatabaseViewInfo, ViewOwner } from "@nootion/shared";
import { api, apiIfChanged } from "../lib/api";
import { sendOrQueue, useOfflineQueue, withQueuedChanges } from "../lib/offline";

export const dbKey = (id: string) => ["database", id] as const;
/** A linked view's copy: the same database with that block's views (refreshed along with the database's key). */
const linkedKey = (id: string, owner?: ViewOwner | null) => (owner ? (["database", id, owner.pageId, owner.blockId] as const) : dbKey(id));
const linkedQuery = (owner?: ViewOwner | null) => (owner ? `?${new URLSearchParams({ page: owner.pageId, block: owner.blockId })}` : "");

interface RowResponse {
  row: DatabaseRow;
  related: Record<string, RelatedRow>;
  /** Names of the people in the row's cells. */
  people: Record<string, string>;
}

/**
 * Server version of each database answer, by the answer itself: a copy changed here (a cell being edited) is not in
 * the map, so it is always asked again in full.
 */
const versions = new WeakMap<DatabaseData, string>();

/** A database; with `owner`, as shown in that linked view (its own views). */
export function useDatabase(id: string, owner?: ViewOwner | null) {
  const { pending } = useOfflineQueue();
  const qc = useQueryClient();
  const key = linkedKey(id, owner);
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const current = qc.getQueryData<DatabaseData>(key);
      const res = await apiIfChanged<{ database: DatabaseData }>(`/databases/${id}${linkedQuery(owner)}`, current && versions.get(current));
      // Unchanged: the same object, so nothing renders again.
      if (!res.data) return current!;
      if (res.etag) versions.set(res.data.database, res.etag);
      return res.data.database;
    },
    // Cells changed offline show their new value until the server has them.
    select: pending ? withQueuedChanges : undefined,
    enabled: !!id,
    // Picks up changes made by other people.
    refetchInterval: () => (document.visibilityState === "visible" ? 5000 : false),
  });
}

/**
 * The database that a tab of another data source shows: as the signed-in user sees it (the same copy as everywhere
 * else, which its mutations update), or through a public link.
 */
export function useSourceDatabase(id: string, token?: string | null) {
  const signedIn = useDatabase(token ? "" : id);
  const published = useQuery({
    queryKey: ["public", token, "database", id, null],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/public/${token}/databases/${id}`)).database,
    enabled: !!token,
  });
  return token ? published : signedIn;
}

/** Databases the user can link to with a relation. */
export function useDatabaseList() {
  return useQuery({ queryKey: ["databases"], queryFn: async () => (await api<{ databases: DatabaseSummary[] }>("/databases")).databases });
}

/** Mutations of a database, with the local copy updated right away. */
export function useDatabaseActions(id: string, owner?: ViewOwner | null) {
  const qc = useQueryClient();
  const key = linkedKey(id, owner);
  const patch = (fn: (d: DatabaseData) => DatabaseData) => qc.setQueryData<DatabaseData>(key, (d) => (d ? fn(d) : d));
  // Every copy of the database: the page itself and its linked views.
  const refresh = () => qc.invalidateQueries({ queryKey: dbKey(id) });

  const updateCell = useMutation({
    // Kept for later when the server can't be reached.
    mutationFn: ({ rowId, propId, value }: { rowId: string; propId: string; value: CellValue }) =>
      sendOrQueue<RowResponse>(`/databases/${id}/rows/${rowId}`, { values: { [propId]: value } }),
    onMutate: ({ rowId, propId, value }) =>
      patch((d) => ({
        ...d,
        rows: d.rows.map((r) =>
          r.id === rowId
            ? { ...r, values: { ...r.values, [propId]: value }, title: d.properties.find((p) => p.id === propId)?.type === "title" ? String(value ?? "") : r.title }
            : r,
        ),
      })),
    onSuccess: (res, { propId }) => {
      if (!res) return;
      const { row, related, people } = res;
      const prop = qc.getQueryData<DatabaseData>(key)?.properties.find((p) => p.id === propId);
      const touchesOtherRows = (prop?.type === "relation" && prop.config.databaseId === id) || prop?.type === "date";
      patch((d) => ({ ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows: d.rows.map((r) => (r.id === row.id ? row : r)) }));
      // Other databases may show this row through relations and rollups; in this one, a relation to itself (sub-items,
      // dependencies) changes the other side, and moving a date can move the rows waiting on it.
      return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "database" && (q.queryKey[1] !== id || touchesOtherRows) });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  const addRow = useMutation({
    mutationFn: (values: Record<string, CellValue> = {}) => api<RowResponse>(`/databases/${id}/rows`, { method: "POST", body: { values } }),
    onSuccess: ({ row, related, people }) => patch((d) => ({ ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows: [...d.rows, row] })),
  });

  const deleteRows = useMutation({
    mutationFn: (ids: string[]) => api(`/databases/${id}/rows/delete`, { method: "POST", body: { ids } }),
    onMutate: (ids) => patch((d) => ({ ...d, rows: d.rows.filter((r) => !ids.includes(r.id)) })),
    onSettled: () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["trash"] })]),
  });

  /** One column set on several rows (multi-select: options added to or removed from each row's own, or replaced). */
  const updateRows = useMutation({
    mutationFn: (body: { ids: string[]; propId: string; value: CellValue; mode?: BulkUpdateMode }) =>
      api<{ ok: true; updated: number }>(`/databases/${id}/rows/update`, {
        method: "POST",
        body: { ids: body.ids, propertyId: body.propId, value: body.value, mode: body.mode ?? "set" },
      }),
    onMutate: ({ ids, propId, value, mode = "set" }) =>
      patch((d) => ({
        ...d,
        rows: d.rows.map((r) => {
          if (!ids.includes(r.id)) return r;
          const own = Array.isArray(r.values[propId]) ? (r.values[propId] as string[]) : [];
          const picked = Array.isArray(value) ? (value as string[]) : [];
          const next: CellValue =
            mode === "add" ? [...own, ...picked.filter((o) => !own.includes(o))] : mode === "remove" ? own.filter((o) => !picked.includes(o)) : value;
          return { ...r, values: { ...r.values, [propId]: Array.isArray(next) && next.length === 0 ? null : next } };
        }),
      })),
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
    // Relations, rollups and automations may change more than the cells written.
    onSettled: () => qc.invalidateQueries({ queryKey: ["database"] }),
  });

  /** A new row right after another one (null: first). */
  const insertRow = useMutation({
    mutationFn: ({ values = {}, after }: { values?: Record<string, CellValue>; after: string | null }) =>
      api<RowResponse>(`/databases/${id}/rows`, { method: "POST", body: { values, after } }),
    onSuccess: ({ row, related, people }, { after }) =>
      patch((d) => {
        const rows = d.rows.filter((r) => r.id !== row.id);
        rows.splice(after === null ? 0 : rows.findIndex((r) => r.id === after) + 1, 0, row);
        return { ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows };
      }),
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  /** Copies a row right after it. */
  const duplicateRow = useMutation({
    mutationFn: (rowId: string) => api<RowResponse>(`/databases/${id}/rows/${rowId}/duplicate`, { method: "POST", body: {} }),
    onSuccess: ({ row, related, people }, rowId) => {
      patch((d) => {
        const rows = [...d.rows];
        rows.splice(rows.findIndex((r) => r.id === rowId) + 1, 0, row);
        return { ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows };
      });
      // Two-way relations show the copy in other databases.
      return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "database" });
    },
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  /** Moves a row right after another one (null: first), in the manual order. */
  const moveRow = useMutation({
    mutationFn: ({ rowId, after }: { rowId: string; after: string | null }) => api(`/databases/${id}/rows/${rowId}/move`, { method: "POST", body: { after } }),
    onMutate: ({ rowId, after }) =>
      patch((d) => {
        const row = d.rows.find((r) => r.id === rowId);
        if (!row) return d;
        const rows = d.rows.filter((r) => r.id !== rowId);
        rows.splice(after === null ? 0 : rows.findIndex((r) => r.id === after) + 1, 0, row);
        return { ...d, rows };
      }),
    onError: (err) => {
      alert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  /** A row's icon is its page's icon. */
  const setRowIcon = useMutation({
    mutationFn: ({ rowId, icon }: { rowId: string; icon: string | null }) => api(`/pages/${rowId}`, { method: "PATCH", body: { icon } }),
    onMutate: ({ rowId, icon }) => patch((d) => ({ ...d, rows: d.rows.map((r) => (r.id === rowId ? { ...r, icon } : r)) })),
    onSettled: refresh,
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  const addProperty = useMutation({
    mutationFn: (p: { name: string; type: PropertyType; config?: PropertyConfig; twoWay?: boolean }) =>
      api<{ property: DatabaseProperty }>(`/databases/${id}/properties`, { method: "POST", body: { config: {}, ...p } }),
    onSuccess: ({ property }) => {
      patch((d) => ({ ...d, properties: [...d.properties, property] }));
      // Rollups are computed by the server; a two-way relation adds a column elsewhere.
      if (property.type === "rollup" || property.type === "relation") return qc.invalidateQueries({ queryKey: ["database"] });
    },
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  // A copy of a column with its values, from the server, which then sends the rows again.
  const duplicateProperty = useMutation({
    mutationFn: ({ propId, name }: { propId: string; name: string }) =>
      api<{ property: DatabaseProperty }>(`/databases/${id}/properties/${propId}/duplicate`, { method: "POST", body: { name } }),
    onSettled: refresh,
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  const updateProperty = useMutation({
    mutationFn: ({ propId, ...body }: { propId: string; name?: string; type?: PropertyType; config?: PropertyConfig; position?: number }) =>
      api<{ property: DatabaseProperty }>(`/databases/${id}/properties/${propId}`, { method: "PATCH", body }),
    onMutate: ({ propId, name, type, config }) => {
      const before = qc.getQueryData<DatabaseData>(key)?.properties.find((p) => p.id === propId);
      patch((d) => ({ ...d, properties: d.properties.map((p) => (p.id === propId ? { ...p, ...(name ? { name } : {}), ...(config ? { config } : {}) } : p)) }));
      // The cover column gives the row pages their covers (see PropertyConfig.cover).
      const wasCover = !!before?.config.cover;
      return { coverChanged: wasCover !== !!(config ?? before?.config)?.cover || (wasCover && !!type && type !== "file") || (wasCover && !!name) };
    },
    // Type changes convert values on the server: reload everything.
    onSettled: (_res, _err, _vars, context) =>
      Promise.all([refresh(), ...(context?.coverChanged ? [qc.invalidateQueries({ queryKey: ["page"] }), qc.invalidateQueries({ queryKey: ["database-row"] })] : [])]),
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  const deleteProperty = useMutation({
    mutationFn: (propId: string) => api(`/databases/${id}/properties/${propId}`, { method: "DELETE" }),
    onMutate: (propId) => patch((d) => ({ ...d, properties: d.properties.filter((p) => p.id !== propId) })),
    onSettled: refresh,
  });

  const updateView = useMutation({
    mutationFn: ({ viewId, ...body }: { viewId: string; config?: ViewConfig; name?: string; type?: ViewType }) =>
      api(`/databases/${id}/views/${viewId}`, { method: "PATCH", body }),
    onMutate: ({ viewId, ...changes }) => patch((d) => ({ ...d, views: d.views.map((v) => (v.id === viewId ? { ...v, ...changes } : v)) })),
    onError: (err) => {
      alert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  const createView = useMutation({
    /** `sourceId`: a view of another database; `newSource`: of a new database made next to this one. */
    mutationFn: (body: { name: string; type: ViewType; duplicateOf?: string; sourceId?: string; newSource?: { title: string } }) =>
      api<{ view: DatabaseViewInfo }>(`/databases/${id}/views`, { method: "POST", body: owner ? { ...body, owner } : body }),
    onSuccess: ({ view }, body) => {
      patch((d) => ({ ...d, views: [...d.views, view] }));
      if (body.newSource) void Promise.all([qc.invalidateQueries({ queryKey: ["databases"] }), qc.invalidateQueries({ queryKey: ["pages"] })]);
    },
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  /** Puts the view tabs in this order (all of them). */
  const reorderViews = useMutation({
    mutationFn: (viewIds: string[]) => api(`/databases/${id}/views/order`, { method: "PUT", body: { viewIds } }),
    onMutate: (viewIds) =>
      patch((d) => ({
        ...d,
        views: viewIds.map((vid) => d.views.find((v) => v.id === vid)).filter((v): v is DatabaseViewInfo => !!v).map((v, position) => ({ ...v, position })),
      })),
    onError: (err) => {
      alert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  const deleteView = useMutation({
    mutationFn: (viewId: string) => api(`/databases/${id}/views/${viewId}`, { method: "DELETE" }),
    onMutate: (viewId) => patch((d) => ({ ...d, views: d.views.filter((v) => v.id !== viewId) })),
    onSettled: refresh,
  });

  /** Turns sub-items or dependencies on or off (their two columns are added or removed). */
  const setStructure = useMutation({
    mutationFn: (body: { subItems?: boolean; dependencies?: boolean }) => api(`/databases/${id}/structure`, { method: "PUT", body }),
    onSettled: refresh,
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
  });

  return { setStructure, updateCell, updateRows, addRow, insertRow, duplicateRow, moveRow, setRowIcon, deleteRows, addProperty, duplicateProperty, updateProperty, deleteProperty, updateView, createView, reorderViews, deleteView, refresh };
}

const VIEW_KEY = "nootion-view-";

const viewKey = (databaseId: string, linkId?: string) => VIEW_KEY + databaseId + (linkId ? `-${linkId}` : "");

/** The view last picked for a database (or a linked view of it) in this browser, if any. */
export function rememberedViewId(databaseId: string, linkId?: string): string | null {
  try {
    return localStorage.getItem(viewKey(databaseId, linkId));
  } catch {
    return null;
  }
}

/** The view shown for a database, remembered per browser. */
export function useActiveView(databaseId: string, views: DatabaseViewInfo[], linkId?: string) {
  const storageKey = viewKey(databaseId, linkId);
  const [picked, setPicked] = useState<string | null>(() => rememberedViewId(databaseId, linkId));
  const view = views.find((v) => v.id === picked) ?? views[0];
  const select = (viewId: string) => {
    setPicked(viewId);
    try {
      localStorage.setItem(storageKey, viewId);
    } catch {
      // Private browsing: the choice just isn't remembered.
    }
  };
  return [view, select] as const;
}

/** The words searched in the views, for each entry of the history, for as long as the app stays open. */
const searches = new Map<string, string>();

/**
 * The words a database's search box held when this entry of the history was left (none on a new visit), and what
 * remembers them. Not saved in the view, nor kept from one visit to the next: rows would seem to be missing.
 */
export function useRememberedSearch(databaseId: string) {
  const slot = `${useLocation().key} ${databaseId}`;
  const remember = useCallback(
    (query: string) => {
      if (query.trim()) searches.set(slot, query);
      else searches.delete(slot);
    },
    [slot],
  );
  return [searches.get(slot) ?? "", remember] as const;
}
