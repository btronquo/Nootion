import { Plus } from "lucide-react";
import { canMoveBetweenGroups, initialValues, t, type RowGroup, type DatabaseData, type DatabaseProperty, type DatabaseRow, type DatabaseViewInfo, type ViewColumn, type ViewContext } from "@nootion/shared";
import { Cell } from "./Cell";
import { OptionChip } from "./OptionPicker";
import { isEmpty } from "./BoardView";
import type { useDatabaseActions } from "./hooks";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { countGroupRows, limitGroups, ShowMoreRows, useShownRows } from "./progressive";
import { useOpenRow } from "../components/RowPeek";
import { markNewPage } from "../lib/newPage";
import { SelectBox, useCardSelect, type RowSelection } from "./selection";

/**
 * Table view on phones: one card per row with its filled-in properties. A tap opens the row,
 * where every property can be edited; a new row opens at once. A long press ticks a card, and taps then tick or untick
 * others, as in the other views.
 */
export function RowCards({
  data,
  actions,
  view,
  ctx,
  rows,
  groups,
  groupProp,
  columns,
  editable,
  rowHref,
  fileUrl,
  selection,
}: {
  data: DatabaseData;
  actions?: ReturnType<typeof useDatabaseActions>;
  view: DatabaseViewInfo | undefined;
  ctx: ViewContext;
  rows: DatabaseRow[];
  groups: RowGroup[] | null;
  groupProp: DatabaseProperty | undefined;
  columns: { prop: DatabaseProperty; col: ViewColumn }[];
  editable: boolean;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
  /** Rows that can be ticked (absent: read-only). */
  selection?: RowSelection;
}) {
  const openRow = useOpenRow();
  const pick = useCardSelect(selection);
  // Cards come a batch at a time, so that a phone stays smooth with thousands of rows.
  const { limit, more } = useShownRows(`${data.id}|${view?.id}|${groupProp?.id}`, 50);
  const shown = columns.filter((c) => c.prop.type !== "title" && c.prop.id !== groupProp?.id);

  async function addRow(group?: { prop: DatabaseProperty; key: string }) {
    try {
      const { row } = await actions!.addRow.mutateAsync(initialValues(ctx, view?.config ?? {}, group));
      markNewPage(row.id);
      openRow(rowHref(row));
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  const card = (row: DatabaseRow) => (
    <div key={row.id} role="listitem">
      <article
        {...pick.bind(row.id)}
        onClick={(e) => {
          // Links inside the card (relations, files) keep their own behaviour.
          if (!(e.target as HTMLElement).closest("a") && !pick.click(row.id, e)) openRow(rowHref(row));
        }}
        aria-label={row.title || t("common.untitled")}
        aria-selected={selection ? selection.selected.has(row.id) : undefined}
        className={`group relative cursor-pointer rounded-lg border bg-white px-3 py-2 select-none [-webkit-touch-callout:none] active:bg-neutral-50 dark:bg-neutral-900 dark:active:bg-neutral-800 ${
          selection?.selected.has(row.id) ? "border-blue-500 ring-1 ring-blue-500" : "border-neutral-200 dark:border-neutral-800"
        }`}
      >
        {selection && <SelectBox row={row} selection={selection} className="absolute right-3 top-2.5 h-4 w-4" />}
        <div className={`font-medium ${selection ? "pr-6" : ""}`}>
          {row.icon && <span className="mr-1">{pageIcon(row.icon)}</span>}
          {row.title ? row.title : <span className="text-neutral-400">{pageTitle("")}</span>}
        </div>
        {shown
          .filter((c) => !isEmpty(row.values[c.prop.id]))
          .map((c) => (
            <div key={c.prop.id} className="-mx-2 flex items-start gap-2 text-xs [&_[role=gridcell]]:min-h-0 [&_[role=gridcell]]:py-0.5 [&_[role=gridcell]]:hover:bg-transparent">
              <span className="w-24 shrink-0 truncate px-2 py-0.5 text-neutral-400" title={c.prop.name}>
                {c.prop.name}
              </span>
              <div className="min-w-0 flex-1">
                <Cell
                  prop={c.prop}
                  value={row.values[c.prop.id] ?? null}
                  rowId={row.id}
                  databaseId={data.id}
                  people={data.people}
                  editable={false}
                  variant="panel"
                  fileUrl={fileUrl}
                  related={data.related}
                  rollupTarget={data.rollupTargets[c.prop.id]}
                  rowHref={(id) => rowHref({ id } as DatabaseRow)}
                  onChange={() => {}}
                  onCreateOption={() => Promise.reject(new Error("read-only"))}
                />
              </div>
            </div>
          ))}
      </article>
    </div>
  );

  const newButton = (group?: { prop: DatabaseProperty; key: string }) => (
    <button
      data-print-hide
      onClick={() => void addRow(group)}
      disabled={actions?.addRow.isPending}
      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-neutral-500 active:bg-neutral-100 dark:active:bg-neutral-800"
    >
      <Plus size={16} /> {t("table.newRow")}
    </button>
  );

  const movable = !!groupProp && canMoveBetweenGroups(groupProp.type);
  return (
    <div className="pt-2 text-sm">
      {groups ? (
        limitGroups(groups, limit).map(({ group: g, rows: shownRows }) => (
          <section key={g.key} aria-label={t("table.group", { name: g.label })} className="mb-3">
            <header className="flex items-center gap-1.5 px-1 py-1.5">
              {g.option ? <OptionChip option={g.option} status={groupProp?.type === "status"} /> : <span className="font-medium">{g.label}</span>}
              <span className="text-xs text-neutral-400">{g.rows.length}</span>
            </header>
            <div role="list" className="space-y-2">{shownRows.map(card)}</div>
            {shownRows.length < g.rows.length ? (
              <ShowMoreRows shown={limit} total={countGroupRows(groups)} onMore={more} />
            ) : (
              editable && movable && newButton({ prop: groupProp, key: g.key })
            )}
          </section>
        ))
      ) : (
        <>
          <div role="list" className="space-y-2">{rows.slice(0, limit).map(card)}</div>
          <ShowMoreRows shown={Math.min(limit, rows.length)} total={rows.length} onMore={more} />
        </>
      )}
      {rows.length === 0 && !editable && <div className="px-1 py-2 text-neutral-400">{t("table.noRows")}</div>}
      {editable && !(groups && movable) && newButton()}
      <div className="px-1 pt-1 text-xs text-neutral-400">
        {rows.length !== data.rows.length ? t("table.countOf", { count: rows.length, total: data.rows.length }) : t("table.count", { count: rows.length })}
      </div>
    </div>
  );
}
