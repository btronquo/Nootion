import { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  canGroupBy,
  canMoveBetweenGroups,
  groupRows,
  initialValues,
  moveToGroup,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type DatabaseViewInfo,
  type ViewContext,
} from "@nootion/shared";
import { Cell } from "./Cell";
import { OptionChip } from "./OptionPicker";
import { orderedColumns } from "./DatabaseTable";
import type { useDatabaseActions } from "./hooks";
import { pageTitle } from "../lib/tree";
import { t } from "@nootion/shared";
import { pageIcon } from "../lib/icons";
import { ShowMoreRows } from "./progressive";
import { usePrinting } from "../lib/print";
import { flipRect, useFlip, type FlipLanding } from "../lib/flip";
import { useOpenRow } from "../components/RowPeek";
import { SelectBox, useCardSelect, type RowSelection } from "./selection";

/** Cards shown at first in each column, and added each time it is scrolled to the bottom. */
const CARDS_BATCH = 50;

export const isEmpty = (v: CellValue | undefined) => v === null || v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);

/** Picks the column a board is split by: the chosen one, or else the first select / checkbox / person column. */
export function boardGroupProp(data: DatabaseData, view: DatabaseViewInfo): DatabaseProperty | undefined {
  const chosen = data.properties.find((p) => p.id === view.config.groupBy && canGroupBy(p.type));
  return (
    chosen ??
    data.properties.find((p) => p.type === "status") ??
    data.properties.find((p) => p.type === "select") ??
    data.properties.find((p) => ["multi_select", "person", "checkbox"].includes(p.type))
  );
}

/** Kanban: one column per value of a property; cards move between columns by drag and drop. */
export function BoardView({
  data,
  actions,
  rowHref,
  fileUrl,
  view,
  ctx,
  rows,
  editable,
  selection,
}: {
  data: DatabaseData;
  actions?: ReturnType<typeof useDatabaseActions>;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
  view: DatabaseViewInfo;
  ctx: ViewContext;
  rows: DatabaseRow[];
  editable: boolean;
  selection?: RowSelection;
}) {
  const openRow = useOpenRow();
  const pick = useCardSelect(selection);
  const prop = boardGroupProp(data, view);
  const groups = useMemo(() => (prop ? groupRows(prop, rows, ctx) : []), [prop, rows, ctx]);
  /** The card being dragged: its row, its column, and its height (the room it takes where it would land). */
  const [dragging, setDragging] = useState<{ rowId: string; from: string; height: number } | null>(null);
  /** Where it would land: a column, and the place among that column's other cards (none in a sorted view). */
  const [over, setOver] = useState<{ group: string; index: number | null } | null>(null);
  /** The card leaves its place once the drag has started (hiding it sooner would stop the drag). */
  const [lifted, setLifted] = useState(false);
  const board = useRef<HTMLDivElement>(null);
  const landing = useRef<FlipLanding | null>(null);
  /** A dropped card waits in its place until the rows show it there (they change a moment later). */
  const [settling, setSettling] = useState<string | null>(null);
  useFlip(board, landing);
  // Cards shown per column (by group key), so that a column of thousands of rows stays light.
  const [shown, setShown] = useState<{ view: string; counts: Record<string, number> }>({ view: view.id, counts: {} });
  const counts = shown.view === view.id ? shown.counts : {};
  const printing = usePrinting();
  const limitOf = (key: string) => (printing ? Infinity : (counts[key] ?? CARDS_BATCH));
  const showMore = (key: string) => setShown({ view: view.id, counts: { ...counts, [key]: limitOf(key) + CARDS_BATCH } });
  const cardProps = orderedColumns(data.properties, view.config.columns).filter((c) => !c.col.hidden && c.prop.type !== "title" && c.prop.id !== prop?.id);
  const movable = editable && !!prop && canMoveBetweenGroups(prop.type);
  // Rows keep a manual order; a sorted view shows its own, so a card can only be dropped in a column there.
  const sorted = (view.config.sorts ?? []).length > 0;

  // The dropped card lands once it is in its column (and at its place there), or after a while whatever happens.
  const landed =
    settling !== null &&
    !!dragging &&
    (() => {
      const g = groups.find((x) => x.key === settling);
      const i = g?.rows.findIndex((r) => r.id === dragging.rowId) ?? -1;
      return i >= 0 && (over?.index === null || over?.index === undefined || sorted || i === over.index);
    })();
  useEffect(() => {
    if (settling === null) return;
    if (landed) return endDrag(settling);
    const timer = setTimeout(() => endDrag(settling), 1500);
    return () => clearTimeout(timer);
  });

  if (!prop) {
    return <p className="rounded border border-dashed border-neutral-300 px-3 py-4 text-sm text-neutral-500 dark:border-neutral-700">{t("board.noGroup")}</p>;
  }

  /** The place among the column's other cards that the pointer points at (between the two cards around it). */
  const placeAt = (section: HTMLElement, y: number, rowId: string) => {
    const cards = [...section.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.card !== rowId);
    const i = cards.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i < 0 ? cards.length : i;
  };

  /** `group`: the column the card ends up in, which it comes back to from the place it was shown at. */
  const endDrag = (group = dragging?.from) => {
    setSettling(null);
    const slot = board.current?.querySelector("[data-board-slot]");
    if (dragging && slot && board.current && group !== undefined) landing.current = { key: `${group}:${dragging.rowId}`, from: flipRect(board.current, slot) };
    setDragging(null);
    setOver(null);
    setLifted(false);
  };

  const drop = (to: string) => {
    if (!dragging || !actions) return endDrag(dragging?.from);
    const row = data.rows.find((r) => r.id === dragging.rowId);
    const target = groups.find((g) => g.key === to);
    if (!row || !target) return endDrag(dragging?.from);
    if (dragging.from !== to)
      actions.updateCell.mutate({ rowId: row.id, propId: prop.id, value: moveToGroup(prop, row.values[prop.id] ?? null, dragging.from, to) });
    // Between two cards: placed right after the card above it in the manual order (before the first one: after
    // the row that comes before that one).
    const index = over?.group === to ? over.index : null;
    const others = target.rows.filter((r) => r.id !== row.id);
    let moved = dragging.from !== to;
    if (!sorted && index !== null && others.length) {
      const order = data.rows.map((r) => r.id).filter((id) => id !== row.id);
      const after = index > 0 ? others[index - 1]!.id : (order[order.indexOf(others[0]!.id) - 1] ?? null);
      const now = data.rows.map((r) => r.id);
      const before = now[now.indexOf(row.id) - 1] ?? null;
      if (after !== before) {
        actions.moveRow.mutate({ rowId: row.id, after });
        moved = true;
      }
    }
    if (!moved) return endDrag(to);
    setOver({ group: to, index });
    setSettling(to);
  };

  /** The column's cards, with the room left for the dragged one where it would land. */
  const cardsOf = (g: (typeof groups)[number]) => {
    const visible = g.rows.length > limitOf(g.key) ? g.rows.slice(0, limitOf(g.key)) : g.rows;
    const slotAt = lifted && dragging && over?.group === g.key && over.index !== null ? over.index : null;
    const items: ({ row: DatabaseRow } | { slot: true })[] = [];
    let i = 0;
    for (const row of visible) {
      const counts = !(dragging?.rowId === row.id && lifted);
      if (counts && i === slotAt) items.push({ slot: true });
      items.push({ row });
      if (counts) i++;
    }
    if (slotAt !== null && slotAt >= i) items.push({ slot: true });
    return items;
  };

  return (
    <div ref={board} className="thin-scroll relative flex gap-3 overflow-x-auto pb-2 text-sm">
      {groups.map((g) => (
        <section
          key={g.key}
          aria-label={t("board.column", { name: g.label })}
          onDragOver={(e) => {
            if (!dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            const index = sorted ? null : placeAt(e.currentTarget, e.clientY, dragging.rowId);
            if (over?.group !== g.key || over.index !== index) setOver({ group: g.key, index });
          }}
          onDrop={(e) => {
            e.preventDefault();
            drop(g.key);
          }}
          className={`flex w-64 shrink-0 flex-col gap-1.5 rounded-lg p-1.5 transition-colors duration-150 ${over?.group === g.key ? "bg-blue-50 dark:bg-blue-950/40" : "bg-neutral-50 dark:bg-neutral-900"}`}
        >
          <header className="flex items-center gap-1.5 px-1 py-0.5">
            {g.option ? <OptionChip option={g.option} status={prop?.type === "status"} /> : <span className="font-medium">{g.label}</span>}
            <span className="text-xs text-neutral-400">{g.rows.length}</span>
          </header>
          {cardsOf(g).map((item) =>
            "slot" in item ? (
              <div
                key="slot"
                data-board-slot=""
                data-flip={`${g.key}:slot`}
                aria-hidden
                style={{ height: dragging?.height }}
                className="nt-board-slot shrink-0 rounded-md border-2 border-dashed border-blue-300 bg-blue-100/40 dark:border-blue-500/50 dark:bg-blue-500/10"
              />
            ) : (
              <article
                key={item.row.id}
                data-card={item.row.id}
                data-flip={`${g.key}:${item.row.id}`}
                draggable={movable}
                onDragStart={(e) => {
                  const card = e.currentTarget;
                  e.dataTransfer.effectAllowed = "move";
                  // A type of its own: the page's text, around the board, takes nothing from it.
                  e.dataTransfer.setData("application/x-nootion-card", item.row.id);
                  liftedImage(e, card);
                  setDragging({ rowId: item.row.id, from: g.key, height: card.offsetHeight });
                  setOver({ group: g.key, index: sorted ? null : placeAt(card.parentElement!, card.getBoundingClientRect().top + 1, item.row.id) });
                  requestAnimationFrame(() => setLifted(!sorted));
                }}
                onDragEnd={() => settling === null && endDrag()}
                {...pick.bind(item.row.id)}
                onClick={(e) => {
                  // Links inside the card (relations, files) keep their own behaviour.
                  if (!(e.target as HTMLElement).closest("a") && !pick.click(item.row.id, e)) openRow(rowHref(item.row));
                }}
                aria-label={item.row.title || t("common.untitled")}
                aria-selected={selection ? selection.selected.has(item.row.id) : undefined}
                className={`group relative cursor-pointer rounded-md ${selection?.selected.has(item.row.id) ? "ring-2 ring-blue-500" : ""} border border-neutral-200 bg-white p-2 shadow-sm hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:hover:bg-neutral-700/70 ${dragging?.rowId === item.row.id ? (lifted ? "hidden" : "opacity-50") : ""}`}
              >
                {selection && <SelectBox row={item.row} selection={selection} className="absolute right-2 top-2.5" />}
                <div className={`font-medium ${selection ? "pr-5" : ""}`}>
                  {item.row.icon && <span className="mr-1">{pageIcon(item.row.icon)}</span>}
                  {item.row.title ? item.row.title : <span className="text-neutral-400">{pageTitle("")}</span>}
                </div>
                {cardProps
                  .filter((c) => !isEmpty(item.row.values[c.prop.id]))
                  .map((c) => (
                    <div
                      key={c.prop.id}
                      className="-mx-2 text-xs [&_[role=gridcell]]:min-h-0 [&_[role=gridcell]]:py-0.5 [&_[role=gridcell]]:hover:bg-transparent"
                      title={c.prop.name}
                    >
                      <Cell
                        prop={c.prop}
                        value={item.row.values[c.prop.id] ?? null}
                        rowId={item.row.id}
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
                  ))}
              </article>
            ),
          )}
          <ShowMoreRows shown={Math.min(limitOf(g.key), g.rows.length)} total={g.rows.length} onMore={() => showMore(g.key)} />
          {movable && actions && (
            <button
              onClick={() => actions.addRow.mutate(initialValues(ctx, view.config, { prop, key: g.key }))}
              className="flex items-center gap-1 rounded px-1.5 py-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
            >
              <Plus size={14} /> {t("board.new")}
            </button>
          )}
        </section>
      ))}
    </div>
  );
}

/**
 * What follows the pointer: the card, lifted (tilted a little, with a deeper shadow). A copy drawn aside, since the
 * browser takes its picture of it right away.
 */
function liftedImage(e: React.DragEvent, card: HTMLElement) {
  const r = card.getBoundingClientRect();
  const pad = 16;
  const wrapper = document.createElement("div");
  wrapper.style.cssText = `position:fixed;top:-10000px;left:0;padding:${pad}px;pointer-events:none;`;
  const copy = card.cloneNode(true) as HTMLElement;
  copy.classList.add("nt-board-lifted");
  for (const a of ["data-card", "data-flip", "aria-label"]) copy.removeAttribute(a);
  copy.style.width = `${r.width}px`;
  wrapper.append(copy);
  // Inside the board, so that the copy keeps the board's colours (dark mode, the page's font).
  (card.closest("section")?.parentElement ?? document.body).append(wrapper);
  e.dataTransfer.setDragImage(wrapper, e.clientX - r.left + pad, e.clientY - r.top + pad);
  setTimeout(() => wrapper.remove(), 0);
}
