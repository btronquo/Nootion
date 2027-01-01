import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Check, ChevronLeft, LayoutTemplate, Pencil, Trash2, X } from "lucide-react";
import { t, type BulkUpdateMode, type CellValue, type DatabaseData, type DatabaseProperty, type DatabaseRow, type PropertyType } from "@nootion/shared";
import type { useDatabaseActions } from "./hooks";
import { Popover } from "./Popover";
import { PropertyIcon } from "./icons";
import { OptionChip } from "./OptionPicker";
import { PersonPicker, RelatedRowsPicker } from "./Cell";
import { askConfirm } from "../lib/confirm";
import { ApplyRowTemplateMenu } from "./RowTemplates";

/** The rows ticked in a view, shared by the table, the board, the gallery and the list. */
export interface RowSelection {
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
}

/** A selection that starts empty again when the key changes (another view). */
export function useRowSelection(key: string): RowSelection {
  const [state, setState] = useState<{ key: string; selected: Set<string> }>({ key, selected: new Set() });
  const selected = state.key === key ? state.selected : EMPTY;
  const setSelected: RowSelection["setSelected"] = useCallback(
    (next) =>
      setState((s) => {
        const current = s.key === key ? s.selected : EMPTY;
        return { key, selected: typeof next === "function" ? next(current) : next };
      }),
    [key],
  );
  return { selected, setSelected };
}
const EMPTY: Set<string> = new Set();

export function toggleRow(selection: RowSelection, rowId: string) {
  selection.setSelected((s) => {
    const next = new Set(s);
    if (next.has(rowId)) next.delete(rowId);
    else next.add(rowId);
    return next;
  });
}

/**
 * The tick box of a card or a line: shown on hover, and on every card once something is selected. `compact` (the small
 * entries of a calendar) takes no room until then.
 */
export function SelectBox({ row, selection, className = "", compact }: { row: DatabaseRow; selection: RowSelection; className?: string; compact?: boolean }) {
  const checked = selection.selected.has(row.id);
  const shown = checked || selection.selected.size > 0;
  const hidden = compact
    ? "hidden group-hover:inline-block group-focus-within:inline-block [@media(hover:none)]:!hidden"
    : "opacity-0 group-hover:opacity-60 [@media(hover:none)]:hidden";
  return (
    <input
      type="checkbox"
      data-select-row
      data-print-hide
      aria-label={t("selection.selectItem", { title: row.title || t("common.untitled") })}
      checked={checked}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onChange={() => toggleRow(selection, row.id)}
      className={`h-3.5 w-3.5 shrink-0 cursor-pointer accent-blue-600 transition-opacity focus-visible:opacity-100 ${shown ? "opacity-100" : hidden} ${className}`}
    />
  );
}

const LONG_PRESS_MS = 500;

/**
 * Picking cards: a long press on a touch screen ticks a card; while some are ticked, a click (or tap) ticks or unticks
 * instead of opening. Returns the handlers to spread on each card, and `click`, which says whether a click was taken.
 */
export function useCardSelect(selection: RowSelection | undefined) {
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const pressed = useRef(false);
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancel, []);
  const bind = (rowId: string) =>
    selection
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            pressed.current = false;
            if (e.pointerType !== "touch") return;
            cancel();
            press.current = {
              x: e.clientX,
              y: e.clientY,
              timer: window.setTimeout(() => {
                press.current = null;
                pressed.current = true;
                toggleRow(selection, rowId);
                navigator.vibrate?.(10);
              }, LONG_PRESS_MS),
            };
          },
          onPointerMove: (e: React.PointerEvent) => {
            if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel();
          },
          onPointerUp: cancel,
          onPointerCancel: cancel,
          onContextMenu: (e: React.MouseEvent) => {
            // The browser's own menu after a long press.
            if (pressed.current || press.current) e.preventDefault();
          },
        }
      : {};
  /**
   * A click on a card: true when it ticked it (or ended a long press), rather than opening it. Shift+click ticks too,
   * to start a selection without aiming at the box.
   */
  const click = (rowId: string, e?: { shiftKey: boolean }) => {
    if (!selection) return false;
    if (pressed.current) {
      pressed.current = false;
      return true;
    }
    if (selection.selected.size === 0 && !e?.shiftKey) return false;
    // Shift+click would also select the text between the two clicks.
    if (e?.shiftKey) window.getSelection()?.removeAllRanges();
    toggleRow(selection, rowId);
    return true;
  };
  return { bind, click };
}

/** Types whose value can be set on all the selected rows at once. */
const BULK_TYPES: readonly PropertyType[] = ["checkbox", "select", "status", "multi_select", "relation", "person"];
export const canBulkEdit = (p: DatabaseProperty) => BULK_TYPES.includes(p.type);

type Actions = ReturnType<typeof useDatabaseActions>;

/** "N selected", with what can be done to them: change a property, select all the rows shown, delete. */
export function SelectionBar({ data, actions, rows, selection }: { data: DatabaseData; actions: Actions; rows: DatabaseRow[]; selection: RowSelection }) {
  const [editing, setEditing] = useState<HTMLElement | null>(null);
  const [templating, setTemplating] = useState<HTMLElement | null>(null);
  // Only the rows still shown count (a filter or a search may have hidden some since).
  const ids = rows.filter((r) => selection.selected.has(r.id)).map((r) => r.id);
  const count = ids.length;
  const { setSelected } = selection;
  useEffect(() => {
    if (!count) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "Escape" || e.defaultPrevented || el?.closest("input:not([type=checkbox]), textarea, [contenteditable=true], [role=dialog]")) return;
      setSelected(new Set());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [count, setSelected]);
  if (!count) return null;
  const button = "flex items-center gap-1 rounded px-2 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800";
  return (
    <div className="mb-1 flex flex-wrap items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300" data-selection-bar data-print-hide>
      <span className="tabular-nums">{t("table.selected", { count })}</span>
      <button onClick={(e) => setEditing(e.currentTarget)} title={t("selection.editTitle")} className={button}>
        <Pencil size={14} /> {t("selection.edit")}
      </button>
      {data.templates.length > 0 && (
        <button onClick={(e) => setTemplating(e.currentTarget)} title={t("template.applyTitle")} className={button} data-apply-template>
          <LayoutTemplate size={14} /> {t("template.apply")}
        </button>
      )}
      {count < rows.length && (
        <button onClick={() => selection.setSelected(new Set(rows.map((r) => r.id)))} className={button}>
          {t("selection.selectAll", { count: rows.length })}
        </button>
      )}
      <button
        onClick={async () => {
          if (!(await askConfirm(t("table.confirmTrash", { count }), { danger: true }))) return;
          actions.deleteRows.mutate(ids);
          selection.setSelected(new Set());
        }}
        className="flex items-center gap-1 rounded px-2 py-0.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
      >
        <Trash2 size={14} /> {t("common.delete")}
      </button>
      <button onClick={() => selection.setSelected(new Set())} aria-label={t("selection.clear")} title={t("selection.clear")} className={`${button} px-1`}>
        <X size={14} />
      </button>
      {templating && (
        <ApplyRowTemplateMenu
          data={data}
          rowIds={ids}
          anchor={templating}
          onClose={() => setTemplating(null)}
          onDone={() => selection.setSelected(new Set())}
        />
      )}
      {editing && (
        <Popover anchor={editing} onClose={() => setEditing(null)} width={260}>
          <BulkEdit
            data={data}
            count={count}
            onApply={(propId, value, mode) => {
              actions.updateRows.mutate({ ids, propId, value, mode });
              setEditing(null);
            }}
          />
        </Popover>
      )}
    </div>
  );
}

/** Picks a column, then the value to give it on every selected row. */
export function BulkEdit({
  data,
  count,
  onApply,
}: {
  data: DatabaseData;
  count: number;
  onApply: (propId: string, value: CellValue, mode?: BulkUpdateMode) => void;
}) {
  const props = data.properties.filter(canBulkEdit);
  const [propId, setPropId] = useState<string | null>(props.length === 1 ? props[0]!.id : null);
  const [mode, setMode] = useState<BulkUpdateMode>("add");
  const [picked, setPicked] = useState<string[]>([]);
  const prop = props.find((p) => p.id === propId);
  const item = "flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800";

  if (!prop) {
    return (
      <div className="p-1" data-bulk-edit>
        <div className="px-2 py-1 text-xs text-neutral-500">{t("selection.pickProperty")}</div>
        {props.map((p) => (
          <button key={p.id} onClick={() => setPropId(p.id)} className={item}>
            <span className="text-neutral-500">
              <PropertyIcon type={p.type} currency={p.config.currency} />
            </span>
            <span className="truncate">{p.name}</span>
          </button>
        ))}
        {!props.length && <p className="px-2 py-1 text-sm text-neutral-500">{t("selection.noProperty")}</p>}
      </div>
    );
  }

  const options = prop.config.options ?? [];
  const clear = (
    <button onClick={() => onApply(prop.id, null)} className={`${item} text-neutral-500`} data-bulk-clear>
      <X size={14} /> {t("selection.clearValue")}
    </button>
  );
  return (
    <div className="p-1" data-bulk-edit>
      <div className="flex items-center gap-1 px-1 py-1 text-sm">
        {props.length > 1 && (
          <button
            onClick={() => setPropId(null)}
            aria-label={t("common.back")}
            className="rounded p-0.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        <span className="text-neutral-500">
          <PropertyIcon type={prop.type} currency={prop.config.currency} />
        </span>
        <span className="truncate font-medium">{prop.name}</span>
      </div>
      {prop.type === "checkbox" && (
        <>
          <button onClick={() => onApply(prop.id, true)} className={item}>
            <input type="checkbox" checked readOnly tabIndex={-1} className="h-3.5 w-3.5 accent-blue-600" /> {t("selection.checked")}
          </button>
          <button onClick={() => onApply(prop.id, false)} className={item}>
            <input type="checkbox" checked={false} readOnly tabIndex={-1} className="h-3.5 w-3.5" /> {t("selection.unchecked")}
          </button>
        </>
      )}
      {(prop.type === "select" || prop.type === "status") && (
        <>
          {options.map((o) => (
            <button key={o.id} onClick={() => onApply(prop.id, o.id)} className={item}>
              <OptionChip option={o} status={prop.type === "status"} />
            </button>
          ))}
          {clear}
        </>
      )}
      {(prop.type === "multi_select" || prop.type === "relation" || prop.type === "person") && (
        <>
          <div role="radiogroup" className="mx-1 mb-1 flex rounded bg-neutral-100 p-0.5 text-xs dark:bg-neutral-800">
            {(["add", "remove", "set"] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={`flex-1 rounded px-1.5 py-0.5 ${mode === m ? "bg-white shadow-sm dark:bg-neutral-700" : "text-neutral-500"}`}
              >
                {t(m === "add" ? "selection.add" : m === "remove" ? "selection.remove" : "selection.replace")}
              </button>
            ))}
          </div>
          {prop.type === "relation" && <RelatedRowsPicker databaseId={prop.config.databaseId ?? ""} selected={picked} onChange={setPicked} />}
          {prop.type === "person" && <PersonPicker selected={picked} onChange={setPicked} />}
          {prop.type === "multi_select" && (
            <div className="max-h-60 overflow-y-auto">
              {options.map((o) => {
                const on = picked.includes(o.id);
                return (
                  <button
                    key={o.id}
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setPicked((p) => (on ? p.filter((x) => x !== o.id) : [...p, o.id]))}
                    className={item}
                  >
                    <span className="flex w-4 justify-center text-blue-600">{on && <Check size={14} />}</span>
                    <OptionChip option={o} />
                  </button>
                );
              })}
            </div>
          )}
          <button
            disabled={!picked.length && mode !== "set"}
            onClick={() => onApply(prop.id, picked.length ? picked : null, mode)}
            className="mx-1 mt-1 w-[calc(100%-0.5rem)] rounded bg-blue-600 px-2 py-1 text-sm text-white hover:bg-blue-700 disabled:opacity-40"
            data-bulk-apply
          >
            {t("selection.apply", { count })}
          </button>
          {clear}
        </>
      )}
    </div>
  );
}
