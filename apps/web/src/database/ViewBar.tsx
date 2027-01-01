import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Copy,
  Download,
  GitFork,
  Link2,
  Eye,
  LayoutTemplate,
  EyeOff,
  ListFilter,
  Lock,
  MoreHorizontal,
  Plus,
  Rows3,
  Search,
  Settings2,
  SquareKanban,
  Table2,
  List,
  LayoutGrid,
  CalendarDays,
  GanttChart,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  t,
  dependencyProps,
  subItemProps,
  type MessageKey,
  canGroupBy,
  calendarDateProp,
  VIEW_TYPES,
  isActiveFilter,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type ViewConfig,
  type ViewSort,
  type ViewType,
  atLeast,
  libraryIconName,
} from "@nootion/shared";
import { Popover } from "./Popover";
import { NewPropertyPicker, PropertySettings } from "./PropertySettings";
import { TemplatesMenu } from "./TemplatesMenu";
import { AutomationsDialog } from "./Automations";
import { FormDialog } from "./FormDialog";
import { PropertyIcon } from "./icons";
import { AddFilterMenu, chipClass, FilterBar, newFilter, type FilterFocus } from "./Filters";
import { orderedColumns } from "./DatabaseTable";
import { boardGroupProp } from "./BoardView";
import type { useDatabaseActions } from "./hooks";
import { api } from "../lib/api";
import { askConfirm } from "../lib/confirm";
import { pageIcon } from "../lib/icons";
import { libraryIconCss, loadLibraryIcons } from "../lib/libraryIcons";
import { IconPanel, remember } from "../components/IconPicker";
import { Link as RouterLink } from "react-router-dom";
import { pageTitle } from "../lib/tree";
import { AddViewMenu, sourceHint } from "./AddViewMenu";

type Actions = ReturnType<typeof useDatabaseActions>;

export const viewTypeLabel = (type: ViewType) => t(`view.${type}` as MessageKey);

const VIEW_ICONS: Record<ViewType, typeof Table2> = { table: Table2, board: SquareKanban, list: List, gallery: LayoutGrid, calendar: CalendarDays, timeline: GanttChart };
const DATE_TYPES = ["date", "created_time", "last_edited_time"];

export function ViewIcon({ type, size = 14 }: { type: ViewType; size?: number }) {
  const Icon = VIEW_ICONS[type] ?? Table2;
  return <Icon size={size} className="shrink-0" />;
}

/** A view's tab icon: the one chosen for it (an emoji, an uploaded icon or a library icon), else its layout's. */
export function ViewTabIcon({ view, size = 14 }: { view: Pick<DatabaseViewInfo, "type" | "config">; size?: number }) {
  const icon = view.config.icon;
  const library = libraryIconName(icon);
  if (library) return <LibraryIcon name={library} size={size} fallback={<ViewIcon type={view.type} size={size} />} />;
  if (icon)
    return (
      <span className="flex shrink-0 items-center justify-center leading-none" style={{ width: size, height: size, fontSize: size }} data-view-icon>
        {pageIcon(icon)}
      </span>
    );
  return <ViewIcon type={view.type} size={size} />;
}

/** An icon of the built-in library, drawn in the color of the text once the library is loaded. */
function LibraryIcon({ name, size, fallback }: { name: string; size: number; fallback: ReactNode }) {
  const icons = useQuery({ queryKey: ["library-icons"], queryFn: async () => [...(await loadLibraryIcons())], staleTime: Infinity });
  const body = icons.data?.find(([n]) => n === name)?.[1];
  // An icon the library no longer has (or a name given over the API): the layout's icon.
  if (icons.data && !body) return fallback;
  return (
    <span
      aria-hidden
      data-view-icon
      className={`shrink-0 ${body ? "bg-current" : ""}`}
      style={{ width: size, height: size, ...(body ? { mask: `${libraryIconCss(body)} center / contain no-repeat` } : {}) }}
    />
  );
}

/** The views whose bar of filters and sorts this person hid on this device (they still apply). */
const HIDDEN_BARS_KEY = "nootion-hidden-filter-bars";

function readHiddenBars(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(HIDDEN_BARS_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function useHiddenBars(): [Set<string>, (viewId: string, hidden: boolean) => void] {
  const [hidden, setHidden] = useState(() => new Set(readHiddenBars()));
  const set = (viewId: string, on: boolean) => {
    const next = new Set(readHiddenBars());
    if (on) next.add(viewId);
    else next.delete(viewId);
    try {
      localStorage.setItem(HIDDEN_BARS_KEY, JSON.stringify([...next].slice(-500)));
    } catch {
      // Private browsing: hidden until the page is reloaded.
    }
    setHidden(next);
  };
  return [hidden, set];
}

/** Where a tab dragged to (x, y) would go among the tabs of `box`: its new index, and the line that shows it. */
function tabDropPlace(box: HTMLElement, x: number, y: number) {
  const rects = [...box.querySelectorAll<HTMLElement>("[data-view-tab]")].map((el) => el.getBoundingClientRect());
  if (!rects.length) return null;
  // The row of tabs under the pointer (they wrap on wide screens), else the nearest one.
  const distance = (r: DOMRect) => (y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0);
  const nearest = Math.min(...rects.map(distance));
  const row = rects.map((r, i) => ({ r, i })).filter(({ r }) => distance(r) === nearest);
  const hit = row.find(({ r }) => x < r.left + r.width / 2);
  const last = row[row.length - 1]!;
  const ref = hit ? hit.r : last.r;
  const base = box.getBoundingClientRect();
  return {
    index: hit ? hit.i : last.i + 1,
    line: { left: (hit ? ref.left - 2 : ref.right) - base.left + box.scrollLeft, top: ref.top - base.top + box.scrollTop, height: ref.height },
  };
}

const control =
  "rounded border border-neutral-200 bg-transparent px-1.5 py-1 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";
const menuItem = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800";

/** View tabs, and the buttons that set the filters, sorts, groups and visible properties of the current view. */
export function ViewBar({
  data,
  host,
  view,
  onSelect,
  actions,
  editable,
  rowsEditable = editable,
  structureEditable = editable,
  search = "",
  onSearch,
}: {
  data: DatabaseData;
  /**
   * On a tab of another data source: the database whose tabs these are (`data` is then the other database, with
   * these tabs).
   */
  host?: DatabaseData;
  view: DatabaseViewInfo;
  onSelect: (viewId: string) => void;
  actions?: Actions;
  /** The views, columns and templates can be changed (not when the database is locked). */
  editable: boolean;
  /** The rows can be changed (still true when the database is locked). */
  rowsEditable?: boolean;
  /** The columns themselves can be added, changed and deleted (not when the database is locked). */
  structureEditable?: boolean;
  /** The words typed in the view's search box, which filters the rows shown. */
  search?: string;
  onSearch?: (query: string) => void;
}) {
  const [menu, setMenu] = useState<{
    kind: "view" | "viewIcon" | "add" | "filter" | "sort" | "group" | "date" | "props" | "more" | "templates";
    anchor: HTMLElement;
  } | null>(null);
  const close = () => setMenu(null);
  const [automations, setAutomations] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const config = view.config;
  const save = (patch: Partial<ViewConfig>) => actions?.updateView.mutate({ viewId: view.id, config: { ...config, ...patch } });
  // The chip whose popover is open, for the view it belongs to.
  const [focused, setFocused] = useState<{ viewId: string; focus: FilterFocus }>({ viewId: view.id, focus: null });
  const filterFocus = focused.viewId === view.id ? focused.focus : null;
  const setFilterFocus = (focus: FilterFocus) => setFocused({ viewId: view.id, focus });
  const simpleFilters = config.simpleFilters ?? [];
  const advancedFilters = config.filters ?? [];
  const activeFilters = [...simpleFilters, ...advancedFilters].filter((f) => isActiveFilter(f, data)).length;
  const sortList = (config.sorts ?? []).filter((s) => data.properties.some((p) => p.id === s.propertyId));
  const sorts = sortList.length;
  // The bar of filters and sorts: a click on Filter or Sort hides it (they still apply, the buttons stay blue).
  const [hiddenBars, setBarHidden] = useHiddenBars();
  const barHidden = hiddenBars.has(view.id);
  const hasBar = !!actions && (simpleFilters.length > 0 || advancedFilters.length > 0 || sorts > 0);
  const barShown = hasBar && !barHidden;
  const barToggle = (label: string) => ({
    title: `${label} · ${barHidden ? t("view.barShow") : t("view.barHide")}`,
    "aria-expanded": barShown,
    "data-bar-toggle": "",
  });
  // A tab being dragged to a new place.
  const tabsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; line: { left: number; top: number; height: number } } | null>(null);
  const justDragged = useRef(false);
  const canReorder = editable && !!actions && data.views.length > 1;
  const reorder = (ids: string[]) => {
    if (ids.some((id, i) => id !== data.views[i]?.id)) actions?.reorderViews.mutate(ids);
  };
  const moveView = (id: string, delta: number) => {
    const ids = data.views.map((v) => v.id);
    const from = ids.indexOf(id);
    const to = Math.max(0, Math.min(ids.length - 1, from + delta));
    ids.splice(to, 0, ...ids.splice(from, 1));
    reorder(ids);
  };
  const startDrag = (e: ReactPointerEvent, id: string) => {
    // With the mouse or a pen; on a touch screen the strip of tabs scrolls instead.
    if (!canReorder || e.button !== 0 || e.pointerType === "touch") return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const from = data.views.findIndex((v) => v.id === id);
    let started = false;
    let to = -1;
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      started = true;
      const place = tabsRef.current && tabDropPlace(tabsRef.current, ev.clientX, ev.clientY);
      if (!place) return;
      to = place.index;
      setDrag({ id, line: place.line });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      setDrag(null);
      if (!started) return;
      // The click that ends a drag doesn't open the tab.
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      if (!commit || to < 0) return;
      const ids = data.views.map((v) => v.id);
      ids.splice(to > from ? to - 1 : to, 0, ...ids.splice(from, 1));
      reorder(ids);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
  const groupProp = view.type === "board" ? boardGroupProp(data, view) : data.properties.find((p) => p.id === config.groupBy);
  const dateProp = view.type === "calendar" || view.type === "timeline" ? calendarDateProp(data.properties, config.dateProperty) : undefined;
  const tool = (on: boolean) =>
    `flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${on ? "text-blue-600 dark:text-blue-400" : "text-neutral-500"}`;
  // The tools show their names, or (a condensed bar) their icons alone, the name in a tooltip.
  const labels = config.toolLabels !== false;
  const named = (label: string) => (labels ? {} : { title: label, "aria-label": label });

  // Only one tab row when there is a single view and nothing to configure.
  if (!actions && data.views.length < 2) return null;

  return (
    // On a phone the tabs and the tools each scroll inside their own strip: the page never gets wider than the screen.
    <div className="flex min-w-0 flex-wrap items-center gap-1 border-b border-neutral-200 pb-1 text-sm dark:border-neutral-800">
      <div
        role="tablist"
        aria-label={t("view.tabs")}
        data-view-tabs
        ref={tabsRef}
        className="relative flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible"
      >
        {data.views.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={v.id === view.id}
            data-view-tab={v.id}
            title={[sourceHint(data, v.id), canReorder ? t("view.dragHint") : undefined].filter(Boolean).join(" · ") || undefined}
            data-view-source-tab={v.source ? v.source.id : undefined}
            onPointerDown={(e) => startDrag(e, v.id)}
            onClick={(e) => {
              if (justDragged.current) return;
              if (v.id === view.id) {
                if (editable) setMenu({ kind: "view", anchor: e.currentTarget });
              } else onSelect(v.id);
            }}
            className={`flex shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 ${v.id === view.id ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"} ${drag?.id === v.id ? "opacity-50" : ""}`}
          >
            <ViewTabIcon view={v} /> <span className="max-w-40 truncate">{v.name}</span>
          </button>
        ))}
        {drag && (
          <span
            aria-hidden
            data-view-drop-line
            className="pointer-events-none absolute w-0.5 rounded bg-blue-500"
            style={{ left: drag.line.left, top: drag.line.top, height: drag.line.height }}
          />
        )}
        {editable && (
          <button
            data-print-hide
            aria-label={t("view.add")}
            onClick={(e) => setMenu({ kind: "add", anchor: e.currentTarget })}
            className="shrink-0 rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Plus size={16} />
          </button>
        )}
      </div>
      {data.locked && (
        <span
          title={t("lock.databaseHint")}
          data-database-locked
          className="ml-1 flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
        >
          <Lock size={12} /> {t("lock.badge")}
        </span>
      )}
      {actions && (
        <div
          className="ml-auto flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
          data-print-hide
          data-view-tools
        >
          {onSearch && <ViewSearch query={search} onChange={onSearch} tool={tool} />}
          {!editable && rowsEditable && (
            <button className={tool(false)} onClick={() => setAutomations(true)} data-automations-button {...named(t("automation.button"))}>
              <Zap size={14} /> {labels && t("automation.button")}
            </button>
          )}
          {editable && (
            <>
              <button
                className={tool(activeFilters > 0)}
                onClick={(e) => {
                  if (simpleFilters.length > 0 || advancedFilters.length > 0) return setBarHidden(view.id, !barHidden);
                  setBarHidden(view.id, false);
                  setMenu({ kind: "filter", anchor: e.currentTarget });
                }}
                {...named(activeFilters > 0 ? `${t("view.filter")} (${activeFilters})` : t("view.filter"))}
                {...(simpleFilters.length > 0 || advancedFilters.length > 0 ? barToggle(t("view.filter")) : {})}
              >
                <ListFilter size={14} /> {labels && t("view.filter")}
                {labels && activeFilters > 0 && ` (${activeFilters})`}
              </button>
              <button
                className={tool(sorts > 0)}
                onClick={(e) => {
                  if (sorts > 0) return setBarHidden(view.id, !barHidden);
                  setBarHidden(view.id, false);
                  setMenu({ kind: "sort", anchor: e.currentTarget });
                }}
                {...named(sorts > 0 ? `${t("view.sort")} (${sorts})` : t("view.sort"))}
                {...(sorts > 0 ? barToggle(t("view.sort")) : {})}
              >
                <ArrowUpDown size={14} /> {labels && t("view.sort")}
                {labels && sorts > 0 && ` (${sorts})`}
              </button>
              {(view.type === "table" || view.type === "board") && (
                <button
                  className={tool(!!groupProp && view.type === "table")}
                  onClick={(e) => setMenu({ kind: "group", anchor: e.currentTarget })}
                  {...named(view.type === "board" ? t("view.columns") : t("view.group"))}
                >
                  <Rows3 size={14} /> {labels && (view.type === "board" ? t("view.columns") : t("view.group"))}
                </button>
              )}
              {(view.type === "calendar" || view.type === "timeline") && (
                <button className={tool(false)} onClick={(e) => setMenu({ kind: "date", anchor: e.currentTarget })} {...named(dateProp?.name ?? t("view.dateProperty"))}>
                  <CalendarDays size={14} /> {labels && (dateProp?.name ?? t("view.dateProperty"))}
                </button>
              )}
              <button className={tool(false)} onClick={(e) => setMenu({ kind: "props", anchor: e.currentTarget })} {...named(t("row.properties"))}>
                <Eye size={14} /> {labels && t("row.properties")}
              </button>
              <button
                className={tool(data.templates.length > 0)}
                onClick={(e) => setMenu({ kind: "templates", anchor: e.currentTarget })}
                {...named(t("template.button"))}
              >
                <LayoutTemplate size={14} /> {labels && t("template.button")}
              </button>
              <button className={tool(false)} onClick={() => setAutomations(true)} data-automations-button {...named(t("automation.button"))}>
                <Zap size={14} /> {labels && t("automation.button")}
              </button>
              {atLeast(data.role, "editor") && (
                <button className={tool(false)} onClick={() => setFormOpen(true)} data-database-form-button {...named(t("dbForm.button"))}>
                  <ClipboardList size={14} /> {labels && t("dbForm.button")}
                </button>
              )}
            </>
          )}
          <button aria-label={t("view.exportImport")} className={tool(false)} onClick={(e) => setMenu({ kind: "more", anchor: e.currentTarget })}>
            <MoreHorizontal size={16} />
          </button>
        </div>
      )}
      {menu?.kind === "templates" && <TemplatesMenu data={data} anchor={menu.anchor} onClose={close} />}
      {automations && <AutomationsDialog data={data} onClose={() => setAutomations(false)} />}
      {formOpen && <FormDialog data={data} onClose={() => setFormOpen(false)} />}
      {menu?.kind === "more" && actions && (
        <Popover anchor={menu.anchor} onClose={close} width={editable ? 300 : 260}>
          {editable && (
            <label className={`${menuItem} cursor-pointer`} data-tool-labels>
              <input type="checkbox" className="accent-blue-600" checked={labels} onChange={(e) => save({ toolLabels: e.target.checked ? undefined : false })} />
              {t("view.toolLabels")}
            </label>
          )}
          {editable && structureEditable && <StructureOptions data={data} actions={actions} />}
          <a className={menuItem} href={`/api/databases/${data.id}/export?viewId=${view.id}`} download onClick={close}>
            <Download size={14} /> {t("view.exportCsv")}
          </a>
          <a className={menuItem} href={`/api/databases/${data.id}/export?viewId=${view.id}&sep=semicolon`} download onClick={close}>
            <Download size={14} /> {t("view.exportExcel")}
          </a>
          <a className={menuItem} href={`/api/databases/${data.id}/export?format=json`} download onClick={close}>
            <Download size={14} /> {t("view.exportJson")}
          </a>
          {editable && atLeast(data.role, "editor") && (
            <button
              className={menuItem}
              onClick={() => {
                close();
                void importCsv(data.id).then((done) => {
                  if (done) void actions.refresh();
                });
              }}
            >
              <Upload size={14} /> {t("view.importCsv")}
            </button>
          )}
        </Popover>
      )}

      {menu?.kind === "view" && actions && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <ViewMenu
            view={view}
            // The tabs keep a view of the database's own rows.
            canDelete={!!view.source || data.views.filter((v) => !v.source).length > 1}
            actions={actions}
            onDuplicated={onSelect}
            onClose={close}
            onPickIcon={() => setMenu({ kind: "viewIcon", anchor: menu.anchor })}
            onMove={canReorder ? (delta) => moveView(view.id, delta) : undefined}
            index={data.views.findIndex((v) => v.id === view.id)}
            count={data.views.length}
          />
        </Popover>
      )}
      {menu?.kind === "viewIcon" && actions && (
        <IconPanel
          anchor={menu.anchor}
          hasIcon={!!config.icon}
          library
          removeLabel={t("view.iconRemove")}
          onClose={close}
          onPick={(icon) => {
            // Library icons can't be page icons: they stay out of the recent ones that the page picker shows too.
            if (icon && !libraryIconName(icon)) remember(icon);
            save({ icon: icon ?? undefined });
            close();
          }}
        />
      )}
      {menu?.kind === "add" && actions && (
        <AddViewMenu
          anchor={menu.anchor}
          hostId={host?.id ?? data.id}
          hostTitle={(host ?? data).title}
          hostIcon={(host ?? data).icon}
          source={view.source}
          views={data.views}
          actions={actions}
          onSelect={onSelect}
          onClose={close}
        />
      )}
      {menu?.kind === "filter" && (
        <AddFilterMenu
          anchor={menu.anchor}
          data={data}
          config={config}
          onClose={close}
          onAdd={(p) => {
            close();
            save({ simpleFilters: [...simpleFilters, newFilter(p, data)] });
            setFilterFocus(simpleFilters.length);
          }}
          onAdvanced={() => {
            close();
            const first = data.properties.find((p) => p.type !== "button");
            if (!advancedFilters.length && first) save({ filters: [newFilter(first, data)] });
            setFilterFocus("advanced");
          }}
        />
      )}
      {barShown && (
        <FilterBar
          data={data}
          config={config}
          editable={editable}
          onChange={save}
          focus={filterFocus}
          setFocus={setFilterFocus}
          leading={
            sorts > 0 && (
              <button
                disabled={!editable}
                className={chipClass(true)}
                onClick={(e) => setMenu({ kind: "sort", anchor: e.currentTarget })}
                aria-label={t("view.sort")}
                data-sort-chip
              >
                {sorts === 1 ? (
                  <>
                    {sortList[0]!.direction === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                    <span className="truncate">{data.properties.find((p) => p.id === sortList[0]!.propertyId)?.name}</span>
                  </>
                ) : (
                  <>
                    <ArrowUpDown size={13} />
                    <span className="truncate">{t("sort.chip", { count: sorts })}</span>
                  </>
                )}
                <ChevronDown size={12} className="shrink-0 opacity-60" />
              </button>
            )
          }
        />
      )}
      {menu?.kind === "sort" && (
        <Popover anchor={menu.anchor} onClose={close} width={380}>
          <SortEditor properties={data.properties} sorts={config.sorts ?? []} onChange={(sorts) => save({ sorts })} />
        </Popover>
      )}
      {menu?.kind === "group" && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <div className="px-2 py-1 text-xs text-neutral-500">{view.type === "board" ? t("view.columnPerValue") : t("view.groupBy")}</div>
          <div className="max-h-72 overflow-y-auto">
            {view.type === "table" && (
              <button className={menuItem} onClick={() => (save({ groupBy: null, collapsedGroups: [] }), close())}>
                <span className="w-3.5" /> {t("calc.none")} {!groupProp && <span className="ml-auto text-blue-600">✓</span>}
              </button>
            )}
            {data.properties
              .filter((p) => canGroupBy(p.type))
              .map((p) => (
                <button key={p.id} className={menuItem} onClick={() => (save({ groupBy: p.id, collapsedGroups: [] }), close())}>
                  <PropertyIcon type={p.type} currency={p.config.currency} /> <span className="truncate">{p.name}</span>
                  {groupProp?.id === p.id && <span className="ml-auto text-blue-600">✓</span>}
                </button>
              ))}
          </div>
        </Popover>
      )}
      {menu?.kind === "date" && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <div className="px-2 py-1 text-xs text-neutral-500">{t("view.calendarBy")}</div>
          {data.properties
            .filter((p) => DATE_TYPES.includes(p.type))
            .map((p) => (
              <button key={p.id} className={menuItem} onClick={() => (save({ dateProperty: p.id }), close())}>
                <PropertyIcon type={p.type} currency={p.config.currency} /> <span className="truncate">{p.name}</span>
                {dateProp?.id === p.id && <span className="ml-auto text-blue-600">✓</span>}
              </button>
            ))}
        </Popover>
      )}
      {menu?.kind === "props" && (
        <PropertiesMenu anchor={menu.anchor} onClose={close} data={data} config={config} save={save} actions={structureEditable ? actions : undefined}>
          {view.type === "table" && (
            <label className={`${menuItem} cursor-pointer`} data-show-hidden-count>
              <input
                type="checkbox"
                className="accent-blue-600"
                checked={config.showHiddenCount !== false}
                onChange={(e) => save({ showHiddenCount: e.target.checked ? undefined : false })}
              />
              {t("view.showHiddenCount")}
            </label>
          )}
          {view.type === "gallery" && (
            <label className={`${menuItem} cursor-pointer`}>
              <input type="checkbox" className="accent-blue-600" checked={config.showPreview !== false} onChange={(e) => save({ showPreview: e.target.checked })} />
              {t("view.showPreview")}
            </label>
          )}
          {view.type === "gallery" && (
            <div className="px-2 py-1.5">
              <div className="mb-1 text-xs text-neutral-500">{t("view.cardSize")}</div>
              <div className="flex rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label={t("view.cardSize")}>
                {(["small", "medium", "large"] as const).map((size) => (
                  <button
                    key={size}
                    role="radio"
                    aria-checked={(config.cardSize ?? "medium") === size}
                    onClick={() => save({ cardSize: size })}
                    className={`flex-1 rounded px-2 py-1 text-xs ${
                      (config.cardSize ?? "medium") === size
                        ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100"
                        : "text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    }`}
                  >
                    {t(size === "small" ? "view.cardSmall" : size === "medium" ? "view.cardMedium" : "view.cardLarge")}
                  </button>
                ))}
              </div>
            </div>
          )}
        </PropertiesMenu>
      )}
    </div>
  );
}

/**
 * The magnifier of the view bar: opens a box whose words filter the rows of the view as they are typed. Escape
 * empties it and closes it; it stays open while it holds words.
 */
function ViewSearch({ query, onChange, tool }: { query: string; onChange: (query: string) => void; tool: (on: boolean) => string }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = () => {
    onChange("");
    setOpen(false);
  };
  if (!open && !query)
    return (
      <button className={tool(false)} onClick={() => setOpen(true)} aria-label={t("view.search")} title={t("view.search")} data-view-search-button>
        <Search size={14} />
      </button>
    );
  return (
    <div className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-neutral-500" role="search" data-view-search>
      <button className="shrink-0" onClick={() => input.current?.focus()} aria-label={t("view.search")} tabIndex={-1}>
        <Search size={14} className={query ? "text-blue-600 dark:text-blue-400" : undefined} />
      </button>
      <input
        ref={input}
        // Opened by its button, not found again on coming back to the page.
        autoFocus={open}
        type="search"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
        onBlur={() => !query && setOpen(false)}
        placeholder={t("view.searchPlaceholder")}
        aria-label={t("view.searchPlaceholder")}
        className="w-36 min-w-0 bg-transparent text-neutral-900 outline-none placeholder:text-neutral-400 sm:w-48 dark:text-neutral-100 [&::-webkit-search-cancel-button]:hidden"
      />
      {query && (
        <button className="shrink-0 rounded p-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" onClick={close} aria-label={t("view.searchClear")} title={t("view.searchClear")}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/**
 * The Properties menu of a view: which columns it shows, and the columns themselves (settings, a new one).
 * The only place to change them in views without a header (list, gallery, calendar…) and on a phone, where
 * a table shows as cards.
 */
function PropertiesMenu({
  anchor,
  onClose,
  data,
  config,
  save,
  actions,
  children,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  data: DatabaseData;
  config: ViewConfig;
  save: (patch: Partial<ViewConfig>) => void;
  actions?: Actions;
  /** Options of the view type shown above the list (a gallery's preview and card size). */
  children?: ReactNode;
}) {
  // The list, a new column's type, or one column's settings.
  const [panel, setPanel] = useState<"list" | "new" | { propId: string }>("list");
  const all = orderedColumns(data.properties, config.columns);
  const setHidden = (propId: string, hidden: boolean) => save({ columns: all.map((x) => (x.prop.id === propId ? { ...x.col, hidden } : x.col)) });
  const editing = typeof panel === "object" ? data.properties.find((p) => p.id === panel.propId) : undefined;
  const back = (
    <button className={`${menuItem} text-neutral-500`} onClick={() => setPanel("list")} data-properties-back>
      <ChevronLeft size={14} /> {t("row.properties")}
    </button>
  );

  if (actions && editing)
    return (
      <Popover anchor={anchor} onClose={onClose} width={editing.type === "formula" ? 420 : 260}>
        {back}
        <PropertySettings
          data={data}
          prop={editing}
          actions={actions}
          onHide={editing.type === "title" ? undefined : () => (setHidden(editing.id, true), setPanel("list"))}
          onDeleted={() => setPanel("list")}
          onDuplicated={(copy) => setPanel({ propId: copy.id })}
        />
      </Popover>
    );
  if (actions && panel === "new")
    return (
      <Popover anchor={anchor} onClose={onClose} width={260}>
        {back}
        <NewPropertyPicker data={data} actions={actions} onAdded={(property, needsSettings) => setPanel(property && needsSettings ? { propId: property.id } : "list")} />
      </Popover>
    );

  const settings = (prop: DatabaseProperty) =>
    actions && (
      <button
        className="shrink-0 rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        aria-label={t("property.settingsOf", { name: prop.name })}
        title={t("property.settingsOf", { name: prop.name })}
        onClick={() => setPanel({ propId: prop.id })}
        data-property-settings
      >
        <Settings2 size={14} />
      </button>
    );
  const title = data.properties.find((p) => p.type === "title");
  return (
    <Popover anchor={anchor} onClose={onClose} width={260}>
      {children}
      <div className="px-2 py-1 text-xs text-neutral-500">{t("view.shownProperties")}</div>
      <div className="max-h-80 overflow-y-auto">
        {title && actions && (
          <div className="flex items-center">
            <button className={menuItem} onClick={() => setPanel({ propId: title.id })}>
              <PropertyIcon type={title.type} currency={title.config.currency} /> <span className="truncate">{title.name}</span>
            </button>
            {settings(title)}
          </div>
        )}
        {all
          .filter((c) => c.prop.type !== "title")
          .map((c) => (
            <div key={c.prop.id} className="flex items-center">
              <button className={menuItem} onClick={() => setHidden(c.prop.id, !c.col.hidden)}>
                <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} /> <span className="truncate">{c.prop.name}</span>
                <span className="ml-auto text-neutral-400" aria-label={c.col.hidden ? t("view.hidden") : t("view.shown")}>
                  {c.col.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </span>
              </button>
              {settings(c.prop)}
            </div>
          ))}
      </div>
      {actions && (
        <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
          <button className={`${menuItem} text-neutral-600 dark:text-neutral-300`} onClick={() => setPanel("new")} data-add-property>
            <Plus size={14} /> {t("table.addProperty")}
          </button>
        </div>
      )}
    </Popover>
  );
}

function ViewMenu({
  view,
  canDelete,
  actions,
  onDuplicated,
  onClose,
  onPickIcon,
  onMove,
  index,
  count,
}: {
  view: DatabaseViewInfo;
  canDelete: boolean;
  actions: Actions;
  onDuplicated: (id: string) => void;
  onClose: () => void;
  /** Opens the icon picker of the view's tab. */
  onPickIcon: () => void;
  /** Present: moves the tab one place to the left (-1) or to the right (1). */
  onMove?: (delta: number) => void;
  index: number;
  count: number;
}) {
  const [name, setName] = useState(view.name);
  const rename = () => name.trim() && name.trim() !== view.name && actions.updateView.mutate({ viewId: view.id, name: name.trim() });
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          className={`${control} flex h-[30px] w-[30px] shrink-0 items-center justify-center text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800`}
          onClick={() => {
            rename();
            onPickIcon();
          }}
          aria-label={t("view.iconChoose")}
          title={t("view.iconChoose")}
          data-view-icon-button
        >
          <ViewTabIcon view={view} size={16} />
        </button>
        <input
          autoFocus
          aria-label={t("view.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => e.key === "Enter" && (rename(), onClose())}
          className={`${control} min-w-0 flex-1`}
        />
      </div>
      {view.source && (
        <RouterLink
          to={`/page/${view.source.id}`}
          onClick={onClose}
          title={t("viewSource.open")}
          data-view-source-link
          className={`${menuItem} mb-1 text-xs text-neutral-600 dark:text-neutral-300`}
        >
          <span className="text-neutral-500">{t("viewSource.label")}</span>
          <span className="w-4 shrink-0 text-center">{pageIcon(view.source.icon) ?? "🗃"}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{pageTitle(view.source.title)}</span>
        </RouterLink>
      )}
      <div className="px-2 py-1 text-xs text-neutral-500">{t("view.layout")}</div>
      {VIEW_TYPES.map((type) => (
        <button key={type} className={menuItem} onClick={() => actions.updateView.mutate({ viewId: view.id, type })}>
          <ViewIcon type={type} /> {viewTypeLabel(type)}
          {view.type === type && <span className="ml-auto text-blue-600">✓</span>}
        </button>
      ))}
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
      <button
        className={menuItem}
        onClick={async () => {
          onClose();
          const { view: copy } = await actions.createView.mutateAsync({ name: t("view.copyName", { name: view.name }), type: view.type, duplicateOf: view.id });
          onDuplicated(copy.id);
        }}
      >
        <Copy size={14} /> {t("view.duplicate")}
      </button>
      {onMove && index > 0 && (
        <button className={menuItem} onClick={() => onMove(-1)} data-view-move-left>
          <ArrowLeft size={14} /> {t("view.moveLeft")}
        </button>
      )}
      {onMove && index < count - 1 && (
        <button className={menuItem} onClick={() => onMove(1)} data-view-move-right>
          <ArrowRight size={14} /> {t("view.moveRight")}
        </button>
      )}
      {canDelete && (
        <button
          className={`${menuItem} text-red-600`}
          onClick={async () => {
            if (!(await askConfirm(t("view.confirmDelete", { name: view.name }), { danger: true }))) return;
            actions.deleteView.mutate(view.id);
            onClose();
          }}
        >
          <Trash2 size={14} /> {t("view.delete")}
        </button>
      )}
    </div>
  );
}

function PropertySelect({
  properties,
  value,
  onChange,
  filter,
}: {
  properties: DatabaseProperty[];
  value: string;
  onChange: (id: string) => void;
  filter?: (p: DatabaseProperty) => boolean;
}) {
  return (
    <select aria-label={t("rollup.property")} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} w-36 min-w-0`}>
      {properties.filter(filter ?? (() => true)).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function SortEditor({ properties, sorts, onChange }: { properties: DatabaseProperty[]; sorts: ViewSort[]; onChange: (sorts: ViewSort[]) => void }) {
  const sortable = (p: DatabaseProperty) => p.type !== "file" && p.type !== "button";
  const unused = properties.filter((p) => sortable(p) && !sorts.some((s) => s.propertyId === p.id));
  return (
    <div className="space-y-1.5 p-1">
      {!sorts.length && <p className="px-1 text-neutral-500">{t("sort.none")}</p>}
      {sorts.map((s, i) => (
        <div key={i} role="group" aria-label={`Tri ${i + 1}`} className="flex items-center gap-1.5">
          <PropertySelect
            properties={properties}
            filter={sortable}
            value={s.propertyId}
            onChange={(propertyId) => onChange(sorts.map((x, j) => (j === i ? { ...x, propertyId } : x)))}
          />
          <select
            aria-label={t("sort.direction")}
            value={s.direction}
            onChange={(e) => onChange(sorts.map((x, j) => (j === i ? { ...x, direction: e.target.value as "asc" | "desc" } : x)))}
            className={`${control} flex-1`}
          >
            <option value="asc">{t("sort.asc")}</option>
            <option value="desc">{t("sort.desc")}</option>
          </select>
          <button
            aria-label={t("sort.remove")}
            onClick={() => onChange(sorts.filter((_, j) => j !== i))}
            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {unused.length > 0 && (
        <button
          className="flex items-center gap-1 rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          onClick={() => onChange([...sorts, { propertyId: unused[0]!.id, direction: "asc" }])}
        >
          <Plus size={14} /> {t("sort.add")}
        </button>
      )}
    </div>
  );
}

/** Asks for a CSV file and adds its rows to the database. */
function importCsv(databaseId: string): Promise<boolean> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv,text/plain";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(false);
      try {
        const res = await api<{ imported: number; createdColumns: string[]; ignoredColumns: string[] }>(`/databases/${databaseId}/import`, {
          method: "POST",
          body: { csv: await file.text() },
        });
        const lines = [t("import.done", { count: res.imported })];
        if (res.createdColumns.length) lines.push(t("import.created", { names: res.createdColumns.join(", ") }));
        if (res.ignoredColumns.length) lines.push(t("import.ignored", { names: res.ignoredColumns.join(", ") }));
        alert(lines.join("\n"));
        resolve(true);
      } catch (e) {
        alert(e instanceof Error ? e.message : String(e));
        resolve(false);
      }
    };
    input.click();
  });
}

/** Sub-items and dependencies, turned on or off for the whole database (they add or remove two columns). */
function StructureOptions({ data, actions }: { data: DatabaseData; actions: Actions }) {
  const sub = subItemProps(data.properties);
  const deps = dependencyProps(data.properties);
  const toggle = async (kind: "subItems" | "dependencies", on: boolean, pair: [DatabaseProperty, DatabaseProperty] | null) => {
    if (!on && pair && !(await askConfirm(t(kind === "subItems" ? "subItems.confirmOff" : "dependencies.confirmOff", { a: pair[0].name, b: pair[1].name }), { danger: true }))) return;
    actions.setStructure.mutate({ [kind]: on });
  };
  const row = (on: boolean, icon: ReactNode, title: string, help: string, onChange: (on: boolean) => void, attr: string) => (
    <label className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" {...{ [attr]: "" }}>
      <span className="mt-0.5 text-neutral-500">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{title}</span>
        <span className="block text-xs text-neutral-500">{help}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-3.5 w-3.5 accent-blue-600" />
    </label>
  );
  return (
    <div className="mb-1 border-b border-neutral-200 pb-1 dark:border-neutral-800">
      <div className="px-2 py-1 text-xs text-neutral-500">{t("subItems.section")}</div>
      {row(!!sub, <GitFork size={14} />, t("subItems.title"), t("subItems.help"), (on) => toggle("subItems", on, sub && [sub.parent, sub.children]), "data-sub-items-option")}
      {row(!!deps, <Link2 size={14} />, t("dependencies.title"), t("dependencies.help"), (on) => toggle("dependencies", on, deps && [deps.blockedBy, deps.blocks]), "data-dependencies-option")}
      {deps && (
        <label className="flex cursor-pointer items-start gap-2 rounded py-1 pl-8 pr-2 text-xs text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">
          <input
            type="checkbox"
            checked={!!deps.blocks.config.shiftDependents}
            onChange={(e) => actions.updateProperty.mutate({ propId: deps.blocks.id, config: { ...deps.blocks.config, shiftDependents: e.target.checked } })}
            className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
            data-shift-dependents
          />
          <span>{t("dependencies.shift")}</span>
        </label>
      )}
    </div>
  );
}
