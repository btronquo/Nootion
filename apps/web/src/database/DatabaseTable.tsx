import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, EyeOff, GripVertical, Info, Maximize2, Plus } from "lucide-react";
import { SkeletonLines } from "../components/Skeleton";
import { plainClick, useOpenRow } from "../components/RowPeek";
import {
  applyView,
  searchRows,
  nestRows,
  subItemProps,
  subItemsOf,
  type TreeRow,
  canGroupBy,
  canMoveBetweenGroups,
  groupRows,
  initialValues,
  moveToGroup,
  type DatabaseViewInfo,
  type ViewContext,
  calcLabel,
  t,
  type MessageKey,
  calcFunctionsFor,
  computeCalc,
  formulaCalcInput,
  rollupCalcInput,
  type CalcFunction,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type PropertyType,
  type SelectOption,
  type ViewColumn,
  type ViewOwner,
} from "@nootion/shared";
import { Cell } from "./Cell";
import { NewPropertyPicker, PropertySettings } from "./PropertySettings";
import { PropertyIcon } from "./icons";
import { Popover } from "./Popover";
import { newOption } from "./OptionPicker";
import { formatCalc, numberFormatOf } from "./format";
import { useActiveView, useDatabase, useDatabaseActions, useRememberedSearch, useSourceDatabase } from "./hooks";
import { ViewBar } from "./ViewBar";
import { BoardView } from "./BoardView";
import { RowCards } from "./RowCards";
import { GalleryView, ListView } from "./MoreViews";
import { CalendarView } from "./Calendar";
import { TimelineView } from "./TimelineView";
import { useIsMobile } from "../lib/mobile";
import { OptionChip } from "./OptionPicker";
import { useSession } from "../lib/session";
import { pageIcon } from "../lib/icons";
import { RowMenu } from "./RowMenu";
import type { MenuAnchor } from "../components/PageMenu";
import { countGroupRows, limitGroups, ShowMoreRows, useShownRows } from "./progressive";
import { useFoldedRows } from "./subItems";
import { SelectionBar, useRowSelection, type RowSelection } from "./selection";
import { createGridNavStore, gridMove, GridNavContext } from "./gridNav";
import { clampOffset, dropIndex, shiftOf, slotOffset } from "./columnDrag";
import { canFill, copyValue, fillRange, sameValue } from "./fillDrag";
import { clampWidth, defaultWidth, isCompact } from "./columnWidth";

/** A column too narrow for its name centres its checkbox, under the header's lone icon. */
const COMPACT_CELL = "[&_[data-checkbox-cell]]:justify-center [&_[data-checkbox-cell]]:px-0";
/** How long a dropped column takes to glide into its place (--nt-dur-base). */
const COLUMN_SETTLE_MS = 180;

const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Columns in the given order of ids (any not in it at the end), or as they are. */
function byOrder<T extends { prop: { id: string } }>(cols: T[], order: string[] | null): T[] {
  if (!order) return cols;
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...cols].sort((a, b) => (rank.get(a.prop.id) ?? order.length) - (rank.get(b.prop.id) ?? order.length));
}

/** Table view of a database the user is signed in to. */
export function DatabaseTable({ id, compact, owner }: { id: string; compact?: boolean; owner?: ViewOwner | null }) {
  const db = useDatabase(id, owner);
  const actions = useDatabaseActions(id, owner);
  if (db.isLoading) return <SkeletonLines count={5} className="py-4" />;
  if (db.isError || !db.data) return <div className="py-4 text-sm text-neutral-500">{t("database.notFound")}</div>;
  return <DatabaseViews data={db.data} actions={actions} compact={compact} rowHref={(r) => `/page/${r.id}`} />;
}

type Actions = ReturnType<typeof useDatabaseActions>;

interface ViewProps {
  data: DatabaseData;
  /** Absent: read-only (public page). */
  actions?: Actions;
  compact?: boolean;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
  /** On a public page: the link, which also serves the databases that tabs of other data sources show. */
  publicToken?: string;
}

/** A database with its view tabs: the chosen view filters, sorts and groups the rows, as a table or a board. */
export function DatabaseViews(props: ViewProps) {
  const { data, actions } = props;
  const [view, select] = useActiveView(data.id, data.views, data.linked?.blockId);
  const editable = !!actions && (data.role === "editor" || data.role === "full");
  // A linked view's views are its page's: the page's editors may change them, whatever the database's lock.
  const viewsEditable = data.linked ? !!actions && data.linked.canEditViews : editable && !data.locked;
  // A tab of another data source: that database's rows and columns, under these tabs.
  if (view?.source) return <SourceViews {...props} key={view.source.id} view={view} select={select} viewsEditable={viewsEditable} source={view.source.id} />;
  return <ViewBody {...props} view={view} select={select} viewsEditable={viewsEditable} />;
}

type BodyProps = ViewProps & { view: DatabaseViewInfo | undefined; select: (viewId: string) => void; viewsEditable: boolean };

/**
 * The rows of another database in a tab of this one. Its rows and columns are changed as in that database (with its
 * rights), the tabs as this database's.
 */
function SourceViews({ source, ...props }: BodyProps & { source: string }) {
  const { data: host, actions: hostActions, view } = props;
  const db = useSourceDatabase(source, props.publicToken);
  const sourceActions = useDatabaseActions(source);
  const data = useMemo(() => db.data && { ...db.data, views: host.views, linked: host.linked }, [db.data, host.views, host.linked]);
  // The tabs (added, changed, moved, deleted) stay this database's.
  const actions = useMemo(
    () =>
      hostActions && {
        ...sourceActions,
        updateView: hostActions.updateView,
        createView: hostActions.createView,
        reorderViews: hostActions.reorderViews,
        deleteView: hostActions.deleteView,
      },
    [hostActions, sourceActions],
  );
  if (db.isLoading) return <SkeletonLines count={5} className="py-4" />;
  if (!data) return <div className="py-4 text-sm text-neutral-500">{t("viewSource.unavailable")}</div>;
  return <ViewBody {...props} data={data} actions={actions} view={view} host={host} />;
}

function ViewBody(props: BodyProps & { host?: DatabaseData }) {
  const { data, actions, view, select, viewsEditable, host } = props;
  const editable = !!actions && (data.role === "editor" || data.role === "full");
  // A locked database keeps its columns and views: its rows can still be filled in.
  const structure = editable && !data.locked;
  const me = useSession().user?.id ?? null;
  const ctx: ViewContext = useMemo(() => ({ ...data, me }), [data, me]);
  const viewRows = useMemo(() => applyView(ctx, view?.config ?? {}), [ctx, view?.config]);
  // The words of the view bar's search box. Rows added while searching stay shown, though they don't match yet.
  // Going back to the page finds them again.
  const [searched, rememberSearch] = useRememberedSearch(data.id + (data.linked ? `-${data.linked.blockId}` : ""));
  const [search, setSearch] = useState<{ query: string; known: Set<string> }>(() => ({ query: searched, known: new Set(searched ? data.rows.map((r) => r.id) : []) }));
  useEffect(() => rememberSearch(search.query), [rememberSearch, search.query]);
  // Rows ticked in the table, the board, the gallery or the list; another view starts with none.
  const selection = useRowSelection(`${data.id}|${view?.id}`);
  const onSearch = (query: string) =>
    setSearch((s) => ({ query, known: s.query.trim() || !query.trim() ? s.known : new Set(data.rows.map((r) => r.id)) }));
  const rows = useMemo(() => {
    if (!search.query.trim()) return viewRows;
    const found = new Set(searchRows(viewRows, data.properties, search.query).map((r) => r.id));
    return viewRows.filter((r) => found.has(r.id) || !search.known.has(r.id));
  }, [viewRows, data.properties, search]);
  return (
    <div>
      {view && (
        <ViewBar
          data={data}
          host={host}
          view={view}
          onSelect={select}
          actions={actions}
          editable={viewsEditable}
          rowsEditable={editable}
          structureEditable={structure}
          search={search.query}
          onSearch={onSearch}
        />
      )}
      {search.query.trim() && !rows.length && viewRows.length > 0 && (
        <p className="px-1 pt-2 text-sm text-neutral-500" data-view-search-empty>
          {t("view.searchEmpty", { query: search.query.trim() })}
        </p>
      )}
      {editable && actions && (
        <div className={selection.selected.size ? "pt-1" : ""}>
          <SelectionBar data={data} actions={actions} rows={rows} selection={selection} />
        </div>
      )}
      {view?.type === "board" ? (
        <div className="pt-2">
          <BoardView {...props} view={view} ctx={ctx} rows={rows} editable={editable} selection={editable ? selection : undefined} />
        </div>
      ) : view?.type === "list" ? (
        <div className="pt-1">
          <ListView {...props} view={view} ctx={ctx} rows={rows} editable={editable} selection={editable ? selection : undefined} />
        </div>
      ) : view?.type === "gallery" ? (
        <div className="pt-3">
          <GalleryView {...props} view={view} ctx={ctx} rows={rows} editable={editable} selection={editable ? selection : undefined} />
        </div>
      ) : view?.type === "timeline" ? (
        <div className="pt-2">
          <TimelineView {...props} view={view} ctx={ctx} rows={rows} editable={editable} selection={editable ? selection : undefined} />
        </div>
      ) : view?.type === "calendar" ? (
        <div className="pt-2">
          <CalendarView {...props} view={view} ctx={ctx} rows={rows} editable={editable} selection={editable ? selection : undefined} />
        </div>
      ) : (
        <TableView {...props} view={view} ctx={ctx} rows={rows} selection={selection} />
      )}
    </div>
  );
}

/** Orders the properties by the view settings; properties missing from the view come last. */
export function orderedColumns(properties: DatabaseProperty[], columns: ViewColumn[] = []) {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const out: { prop: DatabaseProperty; col: ViewColumn }[] = [];
  for (const c of columns) {
    const p = byId.get(c.propertyId);
    if (p) {
      out.push({ prop: p, col: c });
      byId.delete(p.id);
    }
  }
  for (const p of byId.values()) out.push({ prop: p, col: { propertyId: p.id } });
  // The title column always comes first.
  return out.sort((a, b) => Number(b.prop.type === "title") - Number(a.prop.type === "title"));
}

export function TableView({
  data,
  actions,
  compact,
  rowHref,
  fileUrl,
  view,
  ctx,
  rows,
  selection,
}: ViewProps & { view: DatabaseViewInfo | undefined; ctx: ViewContext; rows: DatabaseRow[]; selection: RowSelection }) {
  const editable = !!actions && (data.role === "editor" || data.role === "full");
  const structure = editable && !data.locked;
  const openRow = useOpenRow();
  const groupProp = data.properties.find((p) => p.id === view?.config.groupBy && canGroupBy(p.type));
  // Empty groups are left out of tables (boards show them, to drop cards in).
  const groups = useMemo(() => (groupProp ? groupRows(groupProp, rows, ctx).filter((g) => g.rows.length) : null), [groupProp, rows, ctx]);
  const collapsed = new Set(view?.config.collapsedGroups ?? []);
  // Thousands of rows: only the first ones are put on the page, the next ones come while scrolling.
  const { limit, more } = useShownRows(`${data.id}|${view?.id}|${groupProp?.id}`);
  const toggleGroup = (key: string) => {
    if (!view || !actions || !structure) return;
    const next = collapsed.has(key) ? [...collapsed].filter((k) => k !== key) : [...collapsed, key];
    actions.updateView.mutate({ viewId: view.id, config: { ...view.config, collapsedGroups: next } });
  };
  const addRow = (group?: { prop: DatabaseProperty; key: string }) => actions!.addRow.mutate(initialValues(ctx, view?.config ?? {}, group));
  const columns = useMemo(() => orderedColumns(data.properties, view?.config.columns), [data.properties, view?.config.columns]);
  // A column just dropped is shown in its new place right away, until the view's new order comes back.
  const [dropped, setDropped] = useState<{ order: string[]; of: typeof columns } | null>(null);
  const visible = byOrder(columns.filter((c) => !c.col.hidden), dropped?.of === columns ? dropped.order : null);
  const hidden = columns.filter((c) => c.col.hidden);
  const { selected, setSelected } = selection;
  const [menu, setMenu] = useState<{ propId: string; anchor: HTMLElement } | null>(null);
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  // "Insert left / right" of a column's menu: the type of the new column is picked next to that column.
  const [inserting, setInserting] = useState<{ anchor: HTMLElement; propId: string; side: "left" | "right" } | null>(null);
  const [calcMenu, setCalcMenu] = useState<{ propId: string; anchor: HTMLElement } | null>(null);
  const [showHidden, setShowHidden] = useState<HTMLElement | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  // The column being moved: it follows the pointer (--nt-col-dx on the grid), the others slide aside to make room.
  const [colDrag, setColDrag] = useState<{ id: string; from: number; to: number; width: number; settling: boolean } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();
  const [rowMenu, setRowMenu] = useState<{ rowId: string; anchor: MenuAnchor } | null>(null);
  const rowDrag = useRef<string | null>(null);
  const [dropAt, setDropAt] = useState<{ rowId: string; before: boolean } | null>(null);
  // Keyboard navigation between the cells, as in a spreadsheet.
  const gridRef = useRef<HTMLDivElement>(null);
  const [nav] = useState(createGridNavStore);
  // The cells being filled by dragging a cell's handle: its column, the cell dragged from, and the rows passed over.
  const [fill, setFill] = useState<{ propId: string; from: string; rows: Set<string> } | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  useEffect(() => {
    // The grid's tab stop stays on a cell that is shown (its row may have been deleted, filtered out or folded):
    // otherwise the first one.
    const cells = gridRef.current?.querySelectorAll<HTMLElement>("[data-nav-key]");
    if (!cells) return;
    const key = nav.get();
    if (key && Array.prototype.some.call(cells, (c: HTMLElement) => c.dataset.navKey === key)) return;
    nav.set(cells[0]?.dataset.navKey ?? null);
  });

  /** The arrow keys, Home, End and Tab on a cell move to another cell, scrolled into view. */
  function onGridKeyDown(e: React.KeyboardEvent) {
    const grid = gridRef.current;
    const target = e.target as HTMLElement;
    if (!grid || e.defaultPrevented || e.nativeEvent.isComposing) return;
    // Only keys typed on a cell itself (or on its checkbox or button), not in its editor or its popup.
    const cell = target.closest<HTMLElement>("[data-nav-key]");
    const onCell = target === cell || (target instanceof HTMLInputElement && target.type === "checkbox") || target instanceof HTMLButtonElement;
    if (!cell || !onCell || !grid.contains(cell)) return;
    const row = cell.closest<HTMLElement>("[role=row][data-row-id]");
    if (!row) return;
    const rowEls = Array.from(grid.querySelectorAll<HTMLElement>("[role=row][data-row-id]"));
    const slots = (r: HTMLElement) => Array.from(r.querySelectorAll<HTMLElement>("[data-nav-col]"));
    const here = slots(row);
    const next = gridMove({ row: rowEls.indexOf(row), col: here.findIndex((s) => s.contains(cell)) }, { rows: rowEls.length, cols: here.length }, e);
    const to = next && slots(rowEls[next.row])[next.col]?.querySelector<HTMLElement>("[data-nav-key]");
    if (!to) return;
    e.preventDefault();
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  // Rows keep a manual order; a sorted view shows its own.
  const sorted = (view?.config.sorts ?? []).length > 0;
  const groupOf = useMemo(() => new Map((groups ?? []).flatMap((g) => g.rows.map((r) => [r.id, g.key] as const))), [groups]);
  // Sub-items: rows under their parent (grouped tables stay flat, a row being in one group only).
  const sub = subItemProps(data.properties);
  const [folded, toggleFold] = useFoldedRows(data.id);
  const tree = useMemo(() => (sub && !groups ? nestRows(rows, data.rows, sub.parent.id, folded) : null), [sub, groups, rows, data.rows, folded]);

  /** The rows a menu acts on: the selection when the row is part of it, else the row alone. */
  const menuRows = (rowId: string) => (selected.has(rowId) && selected.size > 1 ? data.rows.filter((r) => selected.has(r.id)) : data.rows.filter((r) => r.id === rowId));
  // Rows the open menu acts on, highlighted (worked out once, not for each row).
  const menuTargets = rowMenu ? (selected.has(rowMenu.rowId) && selected.size > 1 ? selected : new Set([rowMenu.rowId])) : null;

  function openRowMenu(e: React.MouseEvent, rowId: string) {
    if (!actions) return;
    // Text being edited keeps the browser's menu (copy, paste, spelling).
    // (Rows of a database inside a page sit in the page's editor, which is itself editable: only the nearest counts.)
    const field = (e.target as HTMLElement).closest<HTMLElement>("input, textarea, [contenteditable]");
    const editing = !!field && (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type !== "checkbox") || field.isContentEditable);
    if (e.type === "contextmenu" && editing) return;
    e.preventDefault();
    setRowMenu({ rowId, anchor: e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : (e.currentTarget as HTMLElement) });
  }

  /** Adds a row right below another one, in the same group. */
  function addRowBelow(row: DatabaseRow) {
    const key = groupOf.get(row.id);
    const values = initialValues(ctx, view?.config ?? {}, groupProp && key !== undefined && canMoveBetweenGroups(groupProp.type) ? { prop: groupProp, key } : undefined);
    actions!.insertRow.mutate({ values, after: row.id });
  }

  function dropRow(target: DatabaseRow, before: boolean) {
    const rowId = rowDrag.current;
    rowDrag.current = null;
    setDropAt(null);
    if (!rowId || rowId === target.id || !actions) return;
    const order = data.rows.map((r) => r.id).filter((id) => id !== rowId);
    const i = order.indexOf(target.id);
    const after = before ? (i > 0 ? order[i - 1] : null) : target.id;
    actions.moveRow.mutate({ rowId, after });
    // Dropped in another group: it takes that group's value, as on a board.
    const from = groupOf.get(rowId);
    const to = groupOf.get(target.id);
    const moved = data.rows.find((r) => r.id === rowId);
    if (groupProp && moved && from !== undefined && to !== undefined && from !== to && canMoveBetweenGroups(groupProp.type)) {
      actions.updateCell.mutate({ rowId, propId: groupProp.id, value: moveToGroup(groupProp, moved.values[groupProp.id] ?? null, from, to) });
    }
  }

  const widthOf = (c: { prop: DatabaseProperty; col: ViewColumn }) => widths[c.prop.id] ?? c.col.width ?? defaultWidth(c.prop.type);

  // Frozen columns: the first ones, up to the chosen one, stay in view (with the selection boxes before them) when the
  // table scrolls sideways. Not on a phone, where a table shows as cards.
  const frozenCount = visible.findIndex((c) => c.prop.id === view?.config.frozenUntil) + 1;
  // Sticky insets count from inside the scroll area's padding (the margin of the rows' buttons, pl-12).
  const gutterWidth = editable ? 32 : 0;
  const frozenLefts: number[] = [];
  for (let i = 0, left = gutterWidth; i < frozenCount; i++) {
    frozenLefts.push(left);
    left += widthOf(visible[i]);
  }
  const FROZEN = "z-[3] bg-white dark:bg-neutral-900";
  const frozenAt = (i: number): { className: string; style: React.CSSProperties } | null =>
    i < frozenCount
      ? { className: `${FROZEN} ${i === frozenCount - 1 ? "shadow-[3px_0_4px_-3px_rgb(0_0_0/0.25)]" : ""}`, style: { position: "sticky", left: frozenLefts[i] } }
      : null;
  // The selection boxes stick too, and hide what scrolls under the rows' buttons' margin before them.
  const frozenGutter =
    frozenCount > 0
      ? {
          className: `${FROZEN} ${actions ? "before:absolute before:inset-y-0 before:right-full before:w-12 before:bg-white dark:before:bg-neutral-900" : ""}`,
          style: { position: "sticky", left: 0 } as React.CSSProperties,
        }
      : { className: "", style: undefined };

  function saveColumns(next: ViewColumn[]) {
    if (view && actions && structure) actions.updateView.mutate({ viewId: view.id, config: { ...view.config, columns: next } });
  }
  const currentColumns = (): ViewColumn[] => columns.map((c) => ({ ...c.col, width: widths[c.prop.id] ?? c.col.width }));
  const setColumn = (propId: string, patch: Partial<ViewColumn>) => saveColumns(currentColumns().map((c) => (c.propertyId === propId ? { ...c, ...patch } : c)));

  /** Puts a new column (not in the view's list yet) just before or after another one. */
  function placeColumn(id: string, beside: string, side: "left" | "right") {
    const cols = currentColumns().filter((c) => c.propertyId !== id);
    const at = cols.findIndex((c) => c.propertyId === beside);
    if (at < 0) return;
    cols.splice(side === "left" ? at : at + 1, 0, { propertyId: id });
    saveColumns(cols);
  }

  /** Puts a column at another place among the visible ones (hidden columns keep theirs). */
  function moveColumn(id: string, to: number) {
    const cols = currentColumns();
    const from = visible.findIndex((c) => c.prop.id === id);
    if (from < 0 || from === to) return;
    const anchor = visible[to].prop.id;
    const [c] = cols.splice(cols.findIndex((x) => x.propertyId === id), 1);
    const at = cols.findIndex((x) => x.propertyId === anchor);
    cols.splice(to > from ? at + 1 : at, 0, c);
    const order = visible.map((v) => v.prop.id).filter((x) => x !== id);
    order.splice(to, 0, id);
    setDropped({ order, of: columns });
    saveColumns(cols);
  }

  /** Moving a column by its header, as in a spreadsheet: it lifts after a few pixels, follows the pointer, and the
   *  others slide aside to show where it will land. A plain click still opens the column's menu. */
  function startColumnDrag(e: React.PointerEvent, from: number) {
    const id = visible[from]?.prop.id;
    const grid = gridRef.current;
    if (!structure || !id || !grid || visible[from].prop.type === "title" || e.button !== 0) return;
    const x0 = e.clientX;
    const scroller = scrollRef.current;
    const s0 = scroller?.scrollLeft ?? 0;
    const ws = visible.map(widthOf);
    // The title column stays where it is: nothing lands on its other side.
    const titleAt = visible.findIndex((c) => c.prop.type === "title");
    let started = false;
    let to = from;
    let x = x0;
    let raf = 0;

    const update = () => {
      const dx = clampOffset(ws, from, x - x0 + (scroller ? scroller.scrollLeft - s0 : 0));
      grid.style.setProperty("--nt-col-dx", `${dx}px`);
      const k = dropIndex(ws, from, dx, titleAt);
      if (k !== to) {
        to = k;
        setColDrag((d) => d && { ...d, to: k });
      }
    };
    // Near the edges of a table wider than the page, it scrolls along.
    const autoScroll = () => {
      raf = requestAnimationFrame(autoScroll);
      if (!scroller) return;
      const r = scroller.getBoundingClientRect();
      const edge = 48;
      const speed = x < r.left + edge ? -Math.ceil((r.left + edge - x) / 4) : x > r.right - edge ? Math.ceil((x - r.right + edge) / 4) : 0;
      if (!speed) return;
      const before = scroller.scrollLeft;
      scroller.scrollLeft += speed;
      if (scroller.scrollLeft !== before) update();
    };

    const onMove = (ev: PointerEvent) => {
      x = ev.clientX;
      if (!started) {
        if (Math.abs(x - x0) < 4) return;
        started = true;
        document.body.classList.add("nt-dragging-column");
        window.getSelection()?.removeAllRanges();
        setColDrag({ id, from, to, width: ws[from], settling: false });
        raf = requestAnimationFrame(autoScroll);
      }
      update();
    };
    // The click that ends a drag doesn't open the column's menu.
    const swallowClick = () => {
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    // Escape puts it back where it was.
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopPropagation();
      to = from;
      onUp();
      // The button is still down: its release doesn't open the menu either.
      window.addEventListener("pointerup", swallowClick, { once: true });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(raf);
      if (!started) return;
      document.body.classList.remove("nt-dragging-column");
      swallowClick();
      // The column glides into its slot, then the new order is saved.
      grid.style.setProperty("--nt-col-dx", `${slotOffset(ws, from, to)}px`);
      setColDrag((d) => d && { ...d, to, settling: true });
      const finish = () => {
        grid.style.removeProperty("--nt-col-dx");
        if (to !== from) moveColumn(id, to);
        setColDrag(null);
      };
      if (reducedMotion()) finish();
      else setTimeout(finish, COLUMN_SETTLE_MS);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey, true);
  }

  /** Where a column is drawn while one is being moved. */
  function columnMotion(i: number, id: string): { className: string; style?: React.CSSProperties } {
    const frozen = frozenAt(i);
    if (!colDrag) return frozen ?? { className: "" };
    if (id === colDrag.id) return { className: `nt-col-lifted ${colDrag.settling ? "nt-col-settling" : ""} ${frozen?.className ?? ""}`, style: frozen?.style };
    const dx = shiftOf(i, colDrag.from, colDrag.to, colDrag.width);
    return { className: `nt-col-shift ${frozen?.className ?? ""}`, style: { ...frozen?.style, ...(dx ? { transform: `translateX(${dx}px)` } : {}) } };
  }

  /** Copying a cell down (or up) its column, as in a spreadsheet: its handle is pulled over the cells to fill, and on
   *  release they take its value. Escape gives up. */
  function startFill(e: React.PointerEvent, rowId: string, prop: DatabaseProperty) {
    const grid = gridRef.current;
    if (!editable || !actions || !grid || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    // A cell being typed in is saved first: its new value is the one copied.
    const active = document.activeElement;
    if (active instanceof HTMLElement && grid.contains(active)) active.blur();
    // The rows as shown, top to bottom (sub-items shown only to place their parent are left out).
    const order = Array.from(grid.querySelectorAll<HTMLElement>("[role=row][data-row-id]"))
      .filter((r) => !r.dataset.rowContext)
      .map((r) => r.dataset.rowId!);
    let range: string[] = [];
    document.body.classList.add("nt-filling-cells");
    window.getSelection()?.removeAllRanges();
    setFill({ propId: prop.id, from: rowId, rows: new Set() });

    const onMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const over = el?.closest<HTMLElement>("[role=row][data-row-id]");
      // Above or below the table, the range stops at its first or last row.
      let to = over && grid.contains(over) ? over.dataset.rowId! : null;
      if (!to) {
        const r = grid.getBoundingClientRect();
        if (ev.clientY < r.top) to = order[0] ?? null;
        else if (ev.clientY > r.bottom) to = order[order.length - 1] ?? null;
        else return;
      }
      const next = fillRange(order, rowId, to);
      if (next.length === range.length && next.every((id, i) => id === range[i])) return;
      range = next;
      setFill({ propId: prop.id, from: rowId, rows: new Set(next) });
    };
    const end = (apply: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      document.body.classList.remove("nt-filling-cells");
      setFill(null);
      if (!apply || !range.length) return;
      // The value as it is now (an edit saved when the handle was taken counts).
      const current = dataRef.current;
      const source = current.rows.find((r) => r.id === rowId);
      if (!source) return;
      const value = prop.type === "title" ? source.title : (source.values[prop.id] ?? null);
      for (const id of range) {
        const row = current.rows.find((r) => r.id === id);
        if (!row) continue;
        const was = prop.type === "title" ? row.title : row.values[prop.id];
        if (!sameValue(was, value)) actions.updateCell.mutate({ rowId: id, propId: prop.id, value: copyValue(value) });
      }
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      end(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  }

  function startResize(e: React.PointerEvent, prop: DatabaseProperty, start: number) {
    const propId = prop.id;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    let w = start;
    const onMove = (ev: PointerEvent) => {
      w = clampWidth(prop.type, start + ev.clientX - x0);
      setWidths((s) => ({ ...s, [propId]: w }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setColumn(propId, { width: w });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const createOption = (prop: DatabaseProperty) => async (name: string): Promise<SelectOption> => {
    const options = prop.config.options ?? [];
    const o = newOption(name, options);
    await actions!.updateProperty.mutateAsync({ propId: prop.id, config: { ...prop.config, options: [...options, o] } });
    return o;
  };

  const reorderOptions = (prop: DatabaseProperty) => (options: SelectOption[]) => actions!.updateProperty.mutate({ propId: prop.id, config: { ...prop.config, options } });

  const menuProp = menu && data.properties.find((p) => p.id === menu.propId);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const gutter = editable ? "w-8 shrink-0" : "w-0 shrink-0";

  /** Before a title, in a tree: the indent, and the arrow that folds the sub-items with their progress. */
  const treeLead = (node: TreeRow) => {
    const progress = node.childCount ? subItemsOf(data.properties, data.rows, node.row) : null;
    const open = !folded.has(node.row.id);
    return (
      <span className="flex h-[34px] shrink-0 items-center" style={{ paddingLeft: 4 + node.depth * 20 }} data-tree-depth={node.depth}>
        {node.childCount ? (
          <button
            type="button"
            aria-label={open ? t("subItems.collapse") : t("subItems.expand")}
            aria-expanded={open}
            onClick={() => toggleFold(node.row.id)}
            className="flex h-5 w-5 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        {progress && progress.done !== null && (
          <span
            className={`ml-0.5 rounded px-1 text-[11px] tabular-nums ${progress.done === progress.items.length ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" : "bg-neutral-100 text-neutral-500 dark:bg-neutral-800"}`}
            title={t("subItems.progress", { done: progress.done, count: progress.items.length })}
            data-sub-progress
          >
            {progress.done}/{progress.items.length}
          </span>
        )}
      </span>
    );
  };

  const renderRow = (row: DatabaseRow, node?: TreeRow) => (
            <div
              key={row.id}
              role="row"
              data-row-id={row.id}
              data-row-context={node?.context ? "" : undefined}
              onContextMenu={(e) => openRowMenu(e, row.id)}
              onDragOver={(e) => {
                if (!rowDrag.current) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const before = e.clientY < r.top + r.height / 2;
                if (dropAt?.rowId !== row.id || dropAt.before !== before) setDropAt({ rowId: row.id, before });
              }}
              onDrop={(e) => {
                if (!rowDrag.current) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                dropRow(row, e.clientY < r.top + r.height / 2);
              }}
              title={node?.context ? t("subItems.context") : undefined}
              className={`group relative flex border-b border-neutral-200 dark:border-neutral-800 ${menuTargets?.has(row.id) ? "bg-blue-50/60 dark:bg-blue-950/30" : ""} ${node?.context ? "text-neutral-400 dark:text-neutral-500" : ""}`}
            >
              {dropAt?.rowId === row.id && <div className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-blue-500 ${dropAt.before ? "-top-px" : "-bottom-px"}`} />}
              {actions && (
                <div className="absolute right-full top-0 z-[4] flex h-full items-start pr-0.5 pt-1.5 opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100" data-row-handle>
                  {editable && (
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t("table.addRowBelow")}
                      aria-label={t("table.addRowBelow")}
                      onClick={() => addRowBelow(row)}
                      className="flex h-6 w-5 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
                    >
                      <Plus size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={editable && sorted ? t("table.rowHandleSorted") : editable ? t("table.rowHandle") : t("rowMenu.label")}
                    aria-label={t("rowMenu.label")}
                    aria-haspopup="menu"
                    tabIndex={-1}
                    draggable={editable && !sorted}
                    onDragStart={(e) => {
                      rowDrag.current = row.id;
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", row.title);
                      const el = e.currentTarget.closest("[role=row]");
                      if (el) e.dataTransfer.setDragImage(el, 40, 16);
                    }}
                    onDragEnd={() => {
                      rowDrag.current = null;
                      setDropAt(null);
                    }}
                    onClick={(e) => openRowMenu(e, row.id)}
                    className={`flex h-6 w-4 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300 ${editable && !sorted ? "cursor-grab active:cursor-grabbing" : ""}`}
                  >
                    <GripVertical size={15} />
                  </button>
                </div>
              )}
              <div className={`${gutter} ${frozenGutter.className} flex items-center justify-center`} style={frozenGutter.style}>
                {editable && (
                  <input
                    type="checkbox"
                    aria-label={t("table.selectRow")}
                    tabIndex={-1}
                    className={`h-3.5 w-3.5 accent-blue-600 ${selected.has(row.id) ? "" : "opacity-0 group-hover:opacity-60"}`}
                    checked={selected.has(row.id)}
                    onChange={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(row.id)) n.delete(row.id);
                        else n.add(row.id);
                        return n;
                      })
                    }
                  />
                )}
              </div>
              {visible.map((c, i) => {
                const motion = columnMotion(i, c.prop.id);
                const filling = fill?.propId === c.prop.id && (fill.from === row.id || fill.rows.has(row.id));
                return (
                <div key={c.prop.id} style={{ width: widthOf(c), ...motion.style }} className={`group/cell relative shrink-0 border-r border-neutral-200 dark:border-neutral-800 ${isCompact(widthOf(c)) ? COMPACT_CELL : ""} ${motion.className}`} data-nav-col>
                  {c.prop.type === "title" && (row.icon || node) ? (
                    // The row's page icon, before its title, as in Notion (after the indent of a sub-item).
                    <div className="flex items-start">
                      {node && treeLead(node)}
                      {row.icon && (
                        <span className="flex h-[34px] shrink-0 items-center pl-2 leading-none [&_img]:h-4 [&_img]:w-4" data-row-icon>
                          {pageIcon(row.icon)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                      <Cell
                        prop={c.prop}
                        value={c.prop.type === "title" ? row.title : (row.values[c.prop.id] ?? null)}
                        rowId={row.id}
                        databaseId={data.id}
                        people={data.people}
                        editable={editable}
                        fileUrl={fileUrl}
                        related={data.related}
                        rollupTarget={data.rollupTargets[c.prop.id]}
                        rowHref={(id) => rowHref({ id } as DatabaseRow)}
                        onChange={(value: CellValue) => actions?.updateCell.mutate({ rowId: row.id, propId: c.prop.id, value })}
                        onCreateOption={structure ? createOption(c.prop) : undefined}
                        onReorderOptions={structure ? reorderOptions(c.prop) : undefined}
                        wrap={c.col.wrap}
                      />
                      </div>
                    </div>
                  ) : (
                    <Cell
                      prop={c.prop}
                      value={c.prop.type === "title" ? row.title : (row.values[c.prop.id] ?? null)}
                      rowId={row.id}
                      databaseId={data.id}
                      people={data.people}
                      editable={editable}
                      fileUrl={fileUrl}
                      related={data.related}
                      rollupTarget={data.rollupTargets[c.prop.id]}
                      rowHref={(id) => rowHref({ id } as DatabaseRow)}
                      onChange={(value: CellValue) => actions?.updateCell.mutate({ rowId: row.id, propId: c.prop.id, value })}
                      onCreateOption={structure ? createOption(c.prop) : undefined}
                      onReorderOptions={structure ? reorderOptions(c.prop) : undefined}
                      wrap={c.col.wrap}
                    />
                  )}
                  {c.prop.type === "title" && (
                    <Link
                      to={rowHref(row)}
                      // Beside the page; Ctrl, Cmd or the middle button still open it as a page, in a new tab.
                      onClick={(e) => {
                        if (!plainClick(e)) return;
                        e.preventDefault();
                        openRow(rowHref(row));
                      }}
                      data-row-open
                      tabIndex={-1}
                      title={t("common.open")}
                      aria-label={t("table.openRow", { title: row.title || t("common.untitled") })}
                      className="absolute right-1 top-1.5 z-[5] flex items-center gap-1 rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-xs text-neutral-500 opacity-0 hover:bg-neutral-100 group-hover:opacity-100 dark:border-neutral-700 dark:bg-neutral-900"
                    >
                      <Maximize2 size={11} /> {t("common.open")}
                    </Link>
                  )}
                  {filling && (
                    <div
                      className={`pointer-events-none absolute inset-0 z-[4] ring-2 ring-inset ring-blue-400 ${fill.from === row.id ? "" : "bg-blue-50/60 dark:bg-blue-950/30"}`}
                      data-fill-range
                    />
                  )}
                  {editable && !node?.context && canFill(c.prop.type) && (!fill || (fill.from === row.id && fill.propId === c.prop.id)) && (
                    // The handle that copies the cell to the ones it is pulled over, on the focused or hovered cell.
                    <div
                      onPointerDown={(e) => startFill(e, row.id, c.prop)}
                      title={t("table.fillHandle")}
                      aria-hidden
                      data-fill-handle
                      data-print-hide
                      className={`absolute -bottom-px right-1 z-[6] h-2 w-2 cursor-ns-resize rounded-full border border-white bg-blue-500 shadow-sm transition-opacity dark:border-neutral-900 ${fill ? "opacity-100" : "opacity-0 group-hover/cell:opacity-100 group-focus-within/cell:opacity-100"}`}
                    />
                  )}
                </div>
                );
              })}
            </div>
  );

  const renderCalcs = (calcRows: DatabaseRow[]) =>
    (structure || Object.keys(view?.config.calculations ?? {}).length > 0) && (
            <div role="row" aria-label={t("table.calculations")} className="group/calc flex">
              <div className={`${gutter} ${frozenGutter.className}`} style={frozenGutter.style} />
              {visible.map((c, i) => {
                const fn = view?.config.calculations?.[c.prop.id];
                const result = fn ? calcColumn(data, c.prop, fn, calcRows) : null;
                const motion = columnMotion(i, c.prop.id);
                return (
                  <button
                    key={c.prop.id}
                    style={{ width: widthOf(c), ...motion.style }}
                    disabled={!structure}
                    aria-label={t("table.calcOf", { name: c.prop.name })}
                    onClick={(e) => setCalcMenu({ propId: c.prop.id, anchor: e.currentTarget })}
                    className={`flex shrink-0 items-center justify-end gap-1 truncate px-2 py-1.5 text-xs text-neutral-500 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800 ${motion.className}`}
                  >
                    {fn ? (
                      <>
                        <span className="truncate text-neutral-400">{calcShort(fn)}</span>
                        <span className="font-medium tabular-nums text-neutral-800 dark:text-neutral-200">{result ? formatCalc(result, calcFormatProp(data, c.prop)) : "—"}</span>
                      </>
                    ) : (
                      <span className="opacity-0 group-hover/calc:opacity-100">{t("table.calculate")}</span>
                    )}
                  </button>
                );
              })}
            </div>
          );

  if (mobile) {
    return (
      <RowCards
        data={data}
        actions={actions}
        view={view}
        ctx={ctx}
        rows={rows}
        groups={groups}
        groupProp={groupProp}
        columns={visible}
        editable={editable}
        rowHref={rowHref}
        fileUrl={fileUrl}
        selection={editable ? selection : undefined}
      />
    );
  }

  return (
    <div className="text-sm">
      {/* The rows' + and ⋮⋮ buttons sit in the margin on the left, as in Notion. */}
      <div ref={scrollRef} className={`thin-scroll overflow-x-auto ${actions ? "-ml-12 pl-12" : ""} ${compact ? "" : "pb-2"}`}>
        <GridNavContext.Provider value={nav}>
        <div
          ref={gridRef}
          role="grid"
          aria-label={data.title || t("common.database")}
          onKeyDown={onGridKeyDown}
          onFocus={(e) => {
            // The last focused cell (with the keyboard or the mouse) is the one Tab comes back to.
            const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-nav-key]");
            if (cell && gridRef.current?.contains(cell)) nav.set(cell.dataset.navKey!);
          }}
          className="inline-block min-w-full align-top"
        >
          {/* Header */}
          <div role="row" className="flex border-b border-neutral-200 text-neutral-500 dark:border-neutral-800">
            <div className={`${gutter} ${frozenGutter.className} flex items-center justify-center`} style={frozenGutter.style}>
              {editable && (
                <input
                  type="checkbox"
                  aria-label={t("table.selectAll")}
                  data-print-hide
                  className="h-3.5 w-3.5 accent-blue-600 opacity-40 hover:opacity-100 checked:opacity-100"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                />
              )}
            </div>
            {visible.map((c, i) => {
              const motion = columnMotion(i, c.prop.id);
              const compact = isCompact(widthOf(c));
              const description = c.prop.config.description;
              // Hovering the header shows the column's name and what it is for.
              const tip = description ? `${c.prop.name}\n${description}` : compact ? c.prop.name : undefined;
              return (
              <div
                key={c.prop.id}
                role="columnheader"
                style={{ width: widthOf(c), ...motion.style }}
                onPointerDown={(e) => startColumnDrag(e, i)}
                className={`relative shrink-0 select-none border-r border-neutral-200 dark:border-neutral-800 ${motion.className}`}
              >
                <button
                  disabled={!structure}
                  onClick={(e) => setMenu({ propId: c.prop.id, anchor: e.currentTarget })}
                  aria-label={compact ? c.prop.name : undefined}
                  aria-description={description || undefined}
                  title={tip}
                  className={`flex w-full items-center gap-1.5 py-1.5 text-left enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800 ${compact ? "justify-center px-0" : "px-2"}`}
                >
                  <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} size={14} />
                  {!compact && (
                    <span className="truncate" title={description ? undefined : c.prop.name}>
                      {c.prop.name}
                    </span>
                  )}
                  {!compact && description && <Info size={12} className="shrink-0 text-neutral-400" aria-hidden data-property-description-mark />}
                </button>
                {structure && (
                  <div
                    onPointerDown={(e) => startResize(e, c.prop, widthOf(c))}
                    className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-blue-400/40"
                  />
                )}
              </div>
              );
            })}
            {structure && (
              <button data-print-hide aria-label={t("table.addProperty")} onClick={(e) => setAdding(e.currentTarget)} className="flex w-10 shrink-0 items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <Plus size={16} />
              </button>
            )}
            {hidden.length > 0 && view?.config.showHiddenCount !== false && (
              <button data-hidden-columns onClick={(e) => setShowHidden(e.currentTarget)} className="shrink-0 px-2 text-xs hover:text-neutral-800 dark:hover:text-neutral-200">
                {t("table.hidden", { count: hidden.length })}
              </button>
            )}
          </div>

          {groups ? (
            limitGroups(groups, limit, (g) => !collapsed.has(g.key)).map(({ group: g, rows: shownRows }) => {
              const open = !collapsed.has(g.key);
              const cut = shownRows.length < g.rows.length;
              return (
                <Fragment key={g.key}>
                  <div role="row" aria-label={t("table.group", { name: g.label })} className="flex items-center gap-1.5 border-b border-neutral-200 py-1.5 pl-1 dark:border-neutral-800">
                    <button
                      aria-label={open ? t("table.collapseGroup") : t("table.expandGroup")}
                      aria-expanded={open}
                      onClick={() => toggleGroup(g.key)}
                      disabled={!actions}
                      className="sticky left-1 flex items-center gap-1.5 rounded px-1 py-0.5 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800"
                    >
                      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {g.option ? <OptionChip option={g.option} status={groupProp?.type === "status"} /> : <span className="font-medium">{g.label}</span>}
                      <span className="text-xs text-neutral-400">{g.rows.length}</span>
                    </button>
                  </div>
                  {open && shownRows.map((r) => renderRow(r))}
                  {open && cut && <ShowMoreRows shown={limit} total={countGroupRows(groups, (x) => !collapsed.has(x.key))} onMore={more} className="sticky left-0" />}
                  {open && !cut && editable && canMoveBetweenGroups(groupProp!.type) && (
                    <button
                      data-print-hide
                      onClick={() => addRow({ prop: groupProp!, key: g.key })}
                      className="sticky left-0 flex items-center gap-1.5 px-2 py-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                    >
                      <Plus size={14} /> {t("table.newRow")}
                    </button>
                  )}
                  {open && !cut && renderCalcs(g.rows)}
                </Fragment>
              );
            })
          ) : (
            <>
              {tree
                ? (tree.length > limit ? tree.slice(0, limit) : tree).map((n) => renderRow(n.row, n))
                : (rows.length > limit ? rows.slice(0, limit) : rows).map((r) => renderRow(r))}
              <ShowMoreRows shown={Math.min(limit, (tree ?? rows).length)} total={(tree ?? rows).length} onMore={more} className="sticky left-0" />
              {renderCalcs(rows)}
            </>
          )}
          {rows.length === 0 && !editable && <div className="px-3 py-2 text-neutral-400">{t("table.noRows")}</div>}

        </div>
        </GridNavContext.Provider>
      </div>
      {editable && !(groups && canMoveBetweenGroups(groupProp!.type)) && (
        <button
          data-print-hide
          onClick={() => addRow()}
          className="flex w-full items-center gap-1.5 px-2 py-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <Plus size={14} /> {t("table.newRow")}
        </button>
      )}
      <div className="px-2 pt-1 text-xs text-neutral-400">
        {rows.length !== data.rows.length ? t("table.countOf", { count: rows.length, total: data.rows.length }) : t("table.count", { count: rows.length })}
      </div>

      {rowMenu && actions && menuRows(rowMenu.rowId).length > 0 && (
        <RowMenu
          data={data}
          rows={menuRows(rowMenu.rowId)}
          anchor={rowMenu.anchor}
          actions={actions}
          editable={editable}
          rowHref={rowHref}
          onClose={() => setRowMenu(null)}
          onDone={() => setSelected(new Set())}
        />
      )}

      {menu && menuProp && actions && (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={menuProp.type === "formula" ? 420 : 260}>
          <PropertySettings
            data={data}
            prop={menuProp}
            actions={actions}
            onHide={
              menuProp.type === "title"
                ? undefined
                : () => {
                    setColumn(menuProp.id, { hidden: true });
                    setMenu(null);
                  }
            }
            wrapped={!!columns.find((c) => c.prop.id === menuProp.id)?.col.wrap}
            onWrap={(wrap) => setColumn(menuProp.id, { wrap: wrap || undefined })}
            frozen={visible.some((c, i) => c.prop.id === menuProp.id && i < frozenCount)}
            onFreeze={(freeze) => {
              if (view && structure) actions.updateView.mutate({ viewId: view.id, config: { ...view.config, frozenUntil: freeze ? menuProp.id : null } });
              setMenu(null);
            }}
            onInsert={(side) => {
              setInserting({ anchor: menu.anchor, propId: menuProp.id, side });
              setMenu(null);
            }}
            onDuplicated={(copy) => {
              placeColumn(copy.id, menuProp.id, "right");
              setMenu(null);
            }}
            onDeleted={() => setMenu(null)}
          />
        </Popover>
      )}

      {calcMenu && view && actions && (
        <Popover anchor={calcMenu.anchor} onClose={() => setCalcMenu(null)} width={240}>
          <div className="max-h-80 overflow-y-auto">
            {[null, ...calcFunctionsFor(calcType(data, data.properties.find((p) => p.id === calcMenu.propId)!))].map((fn) => (
              <button
                key={fn ?? "none"}
                onClick={() => {
                  const calculations = { ...(view.config.calculations ?? {}) };
                  if (fn) calculations[calcMenu.propId] = fn;
                  else delete calculations[calcMenu.propId];
                  actions.updateView.mutate({ viewId: view.id, config: { ...view.config, calculations } });
                  setCalcMenu(null);
                }}
                className="flex w-full items-center rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {fn ? calcLabel(fn) : t("calc.none")}
              </button>
            ))}
          </div>
        </Popover>
      )}

      {adding && actions && (
        <Popover anchor={adding} onClose={() => setAdding(null)} width={260}>
          <NewPropertyPicker
            data={data}
            actions={actions}
            onPicked={() => setAdding(null)}
            onAdded={(property, needsSettings) => property && needsSettings && setMenu({ propId: property.id, anchor: adding })}
          />
        </Popover>
      )}

      {inserting && actions && (
        <Popover anchor={inserting.anchor} onClose={() => setInserting(null)} width={260}>
          <NewPropertyPicker
            data={data}
            actions={actions}
            onPicked={() => setInserting(null)}
            onAdded={(property, needsSettings) => {
              if (!property) return;
              placeColumn(property.id, inserting.propId, inserting.side);
              if (needsSettings) setMenu({ propId: property.id, anchor: inserting.anchor });
            }}
          />
        </Popover>
      )}

      {showHidden && (
        <Popover anchor={showHidden} onClose={() => setShowHidden(null)} width={220}>
          {hidden.map((c) => (
            <button
              key={c.prop.id}
              disabled={!structure}
              onClick={() => {
                setColumn(c.prop.id, { hidden: false });
                if (hidden.length === 1) setShowHidden(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800"
            >
              <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} size={14} />{" "}
              <span className="truncate" title={c.prop.name}>
                {c.prop.name}
              </span>
              {structure && <span className="ml-auto text-xs text-blue-600">{t("common.show")}</span>}
            </button>
          ))}
          {structure && view && (
            // The button itself can go: the hidden columns stay in the Properties menu of the view bar.
            <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
              <button
                onClick={() => {
                  actions!.updateView.mutate({ viewId: view.id, config: { ...view.config, showHiddenCount: false } });
                  setShowHidden(null);
                }}
                title={t("table.hideHiddenCountHelp")}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                data-hide-hidden-count
              >
                <EyeOff size={14} /> {t("table.hideHiddenCount")}
              </button>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

/** Short labels shown before the result under a column. */
const calcShort = (fn: CalcFunction) => t(`calc.short.${fn}` as MessageKey);

function columnValues(data: DatabaseData, prop: DatabaseProperty, rows = data.rows): { values: CellValue[]; type: PropertyType } {
  const values = rows.map((r) => (prop.type === "title" ? r.title : (r.values[prop.id] ?? null)));
  if (prop.type === "rollup") return rollupCalcInput(values, data.rollupTargets[prop.id] ?? null);
  if (prop.type === "formula") return formulaCalcInput(values);
  return { values, type: prop.type };
}

/** Type that decides which calculations a column offers (rollups use what they compute). */
function calcType(data: DatabaseData, prop: DatabaseProperty): PropertyType {
  return columnValues(data, prop).type;
}

// Results by list of rows (a new list whenever the data, the filters or the sorts change), then by column and function:
// a table re-renders on every hover or drag, and going through thousands of rows each time would show.
const calcCache = new WeakMap<DatabaseRow[], Map<DatabaseProperty, Map<CalcFunction, ReturnType<typeof computeCalc> | null>>>();

function calcColumn(data: DatabaseData, prop: DatabaseProperty, fn: CalcFunction, rows: DatabaseRow[]) {
  let byProp = calcCache.get(rows);
  if (!byProp) calcCache.set(rows, (byProp = new Map()));
  let byFn = byProp.get(prop);
  if (!byFn) byProp.set(prop, (byFn = new Map()));
  if (byFn.has(fn)) return byFn.get(fn)!;
  const { values, type } = columnValues(data, prop, rows);
  const result = calcFunctionsFor(type).includes(fn) ? computeCalc(fn, values, type) : null;
  byFn.set(fn, result);
  return result;
}

/** Property whose number format applies to a column's result (a rollup's target for rollups). */
function calcFormatProp(data: DatabaseData, prop: DatabaseProperty) {
  const p = prop.type === "rollup" ? (data.rollupTargets[prop.id] ?? null) : prop;
  return p && numberFormatOf(p);
}
