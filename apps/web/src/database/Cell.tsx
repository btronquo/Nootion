import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileText, FileX, Paperclip, Upload, X } from "lucide-react";
import {
  buttonConfigSchema,
  emptyButtonConfig,
  COMPUTED_TYPES,
  type CellValue,
  type DatabaseProperty,
  type DateValue,
  type FileValue,
  type FormulaResult,
  type RelatedRow,
  type RollupValue,
  type SelectOption,
} from "@nootion/shared";
import { useUserDirectory } from "../lib/queries";
import { uploadFile } from "../editor/upload";
import { deleteFile } from "../lib/deleteFile";
import { pickFiles } from "../editor/upload";
import { fileSources } from "../plugins/registry";
import { formatCalc, formatDate, formatDateString, formatNumber, numberFormatOf, parseNumberInput } from "./format";
import { useDatabase } from "./hooks";
import { pageTitle } from "../lib/tree";
import { OptionChip, OptionPicker, SHEET_ROW, SHEET_SEARCH } from "./OptionPicker";
import { Popover, usePopoverSide } from "./Popover";
import { BottomSheet, useInSheet } from "./BottomSheet";
import { useIsMobile } from "../lib/mobile";
import { ButtonAction } from "../buttons/ButtonAction";
import { pluginCell } from "../plugins/PluginCell";
import { linkHref, phoneHref, t, uniqueIdText } from "@nootion/shared";
import { pageIcon } from "../lib/icons";
import { GridNavContext, typesIntoCell, useGridCell } from "./gridNav";

export interface CellProps {
  prop: DatabaseProperty;
  value: CellValue;
  rowId: string;
  /** The row's database, for button columns. */
  databaseId?: string;
  people: Record<string, string>;
  editable: boolean;
  onChange: (value: CellValue) => void;
  /** Absent: new options can't be added (a locked database). */
  onCreateOption?: (name: string) => Promise<SelectOption>;
  /** Present: the options of a select or status column can be reordered by dragging them in the cell's menu. */
  onReorderOptions?: (options: SelectOption[]) => void;
  /** "table": compact, one line. "panel": property list of an opened row. */
  variant?: "table" | "panel";
  /** Address of an attached file (differs on public pages). */
  fileUrl?: (id: string) => string;
  /** Titles of the rows that relation cells point to. */
  related?: Record<string, RelatedRow>;
  /** Property computed by a rollup column. */
  rollupTarget?: DatabaseProperty | null;
  /** Address of a related row's page (differs on public pages). */
  rowHref?: (id: string) => string;
  /** In a table: the value goes on as many lines as it needs instead of being cut at the column's width. */
  wrap?: boolean;
}

/**
 * A one-line value that must stay inside its cell: an inline-block (an inline `<a>` ignores
 * `overflow`, so a long link spilled over the next columns), at most as wide as the cell,
 * cut with an ellipsis. Only the text is clickable, not the empty space after it.
 */
const CLIP = "inline-block max-w-full truncate align-top";
/** The same value in a column that wraps: on several lines, long words and addresses broken anywhere. */
const WRAPPED = "inline-block max-w-full whitespace-pre-wrap align-top [overflow-wrap:anywhere]";
const LINK = "text-blue-600 underline dark:text-blue-400";
const EMPTY = <span className="text-neutral-300 dark:text-neutral-600">{t("cell.empty")}</span>;
/** The ring of the focused cell, inside it (a ring outside would be hidden under the next cells). */
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400";
/** Column types edited in the cell itself, in a text input. */
const INLINE_TYPES = ["title", "text", "number", "currency", "percent", "url", "email", "phone", "plugin"];
/** Column types edited in an option picker, whose search a typed character starts. */
const PICKER_TYPES = ["select", "multi_select", "status"];
/** Column types edited in a popup: on a phone, in a sheet from the bottom of the screen rather than in a popover. */
const SHEET_TYPES = [...PICKER_TYPES, "person", "relation", "date", "file"];

/** After a popup editor closes: the cell takes the focus back, unless the user clicked something else that took it. */
const focusLeftWithPopup = () => {
  const el = document.activeElement;
  return !el || el === document.body || !!el.closest(".nt-pop, .nt-sheet");
};

/** In a table: Enter or Space presses the control of a cell that is only a control (a checkbox, a button). */
const pressesControl = (e: React.KeyboardEvent) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ");

/** Displays a cell and edits it in place, with an editor suited to the column type. */
export function Cell(props: CellProps) {
  const { prop, value, editable } = props;
  const [editing, setEditing] = useState(false);
  // The character typed on the cell that started editing it: the editor starts with it.
  const [seed, setSeed] = useState<string | undefined>();
  const ref = useRef<HTMLDivElement>(null);
  const canEdit = editable && !COMPUTED_TYPES.includes(prop.type);
  const panel = props.variant === "panel";
  const sheet = useIsMobile() && SHEET_TYPES.includes(prop.type);
  // In a table, the grid's arrow keys reach this cell, and only its last focused cell is a tab stop.
  const grid = useGridCell(props.rowId, prop.id);
  const gridAttrs = grid ? { role: "gridcell", "aria-label": prop.name, "data-nav-key": grid.key, tabIndex: grid.tabStop ? 0 : -1 } : {};

  const edit = (text?: string) => {
    setSeed(text);
    setEditing(true);
  };
  /** Out of the editor; after Enter or Escape the cell keeps the focus, for the arrow keys to go on from it. */
  const stop = (refocus: boolean) => {
    setEditing(false);
    setSeed(undefined);
    if (refocus) ref.current?.focus({ preventScroll: true });
  };

  if (prop.type === "checkbox") {
    return (
      <div
        ref={ref}
        {...gridAttrs}
        onKeyDown={
          grid
            ? (e) => {
                if (!pressesControl(e)) return;
                e.preventDefault();
                if (canEdit) props.onChange(value !== true);
              }
            : undefined
        }
        data-checkbox-cell
        className={`flex h-full items-center ${panel ? "" : "px-2"} ${grid ? FOCUS : ""}`}
      >
        <input
          type="checkbox"
          aria-label={prop.name}
          tabIndex={grid ? -1 : undefined}
          className="h-4 w-4 accent-blue-600"
          checked={value === true}
          disabled={!canEdit}
          onChange={(e) => props.onChange(e.target.checked)}
        />
      </div>
    );
  }

  if (prop.type === "button") {
    const config = buttonConfigSchema.safeParse(prop.config.button ?? {});
    return (
      <div
        ref={ref}
        {...gridAttrs}
        onKeyDown={
          grid
            ? (e) => {
                if (!pressesControl(e)) return;
                e.preventDefault();
                e.currentTarget.querySelector<HTMLButtonElement>("[data-button-run]")?.click();
              }
            : undefined
        }
        className={`flex h-full items-center ${panel ? "py-1" : "px-2"} ${grid ? FOCUS : ""}`}
        data-button-cell
      >
        <ButtonAction
          tabIndex={grid ? -1 : undefined}
          compact={!panel}
          label={prop.name}
          config={config.success ? config.data : emptyButtonConfig()}
          source={props.databaseId && !props.fileUrl ? { kind: "column", databaseId: props.databaseId, propertyId: prop.id, rowId: props.rowId } : null}
        />
      </div>
    );
  }

  if (prop.type === "plugin") {
    const drawn = pluginCell(prop, { value, editable: canEdit, variant: props.variant ?? "table", onChange: props.onChange });
    if (drawn && !grid) return drawn;
    if (drawn)
      // The plugin draws its own controls: Enter goes into them, Escape comes back to the cell.
      return (
        <div
          ref={ref}
          {...gridAttrs}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === "F2")) {
              const inner = e.currentTarget.querySelector<HTMLElement>("input, select, textarea, button, a[href], [tabindex], [contenteditable=true]");
              if (inner) {
                e.preventDefault();
                inner.focus();
              }
            } else if (e.target !== e.currentTarget && e.key === "Escape") {
              e.preventDefault();
              e.currentTarget.focus();
            }
          }}
          className={`h-full ${FOCUS}`}
        >
          {drawn}
        </div>
      );
  }

  // A plugin column whose plugin is off is edited as a plain text.
  const inline = INLINE_TYPES.includes(prop.type);
  return (
    <div
      ref={ref}
      role="gridcell"
      tabIndex={canEdit ? 0 : -1}
      aria-label={prop.name}
      {...gridAttrs}
      onClick={() => canEdit && edit()}
      onKeyDown={(e) => {
        // Keys typed in the cell's editor, or in its popup (which React passes up to here), are theirs.
        if (!canEdit || editing || e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === "F2") {
          e.preventDefault();
          edit();
        } else if (
          grid &&
          (inline || PICKER_TYPES.includes(prop.type)) &&
          typesIntoCell({ ...e, altGraph: e.getModifierState("AltGraph"), isComposing: e.nativeEvent.isComposing })
        ) {
          // As in a spreadsheet: typing on a cell replaces its value (or searches its options) with what is typed.
          e.preventDefault();
          edit(e.key);
        }
      }}
      className={`relative min-h-[34px] ${panel ? "rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" : "h-full px-2 py-1.5"} ${canEdit ? "cursor-text" : ""} ${FOCUS}`}
    >
      {editing && inline ? <InlineEditor {...props} seed={seed} onDone={stop} /> : <Display {...props} />}
      {editing && sheet && (
        <BottomSheet title={prop.name} onClose={() => stop(focusLeftWithPopup())}>
          <PopupEditor {...props} seed={seed} onDone={() => stop(true)} />
        </BottomSheet>
      )}
      {editing && !inline && !sheet && (
        <Popover anchor={ref.current} onClose={() => stop(focusLeftWithPopup())} width={prop.type === "date" ? 340 : prop.type === "file" ? 300 : 260}>
          <PopupEditor {...props} seed={seed} onDone={() => stop(true)} />
        </Popover>
      )}
    </div>
  );
}

/** A percentage as a bar (0 to 100 %, beyond is shown full), with its value after it. */
function ProgressBar({ value, label }: { value: number; label: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <div className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
        <div className={`h-full rounded-full ${width >= 100 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${width}%` }} />
      </div>
      <span className="shrink-0 text-xs tabular-nums text-neutral-500">{label}</span>
    </div>
  );
}

function Display(props: CellProps) {
  const { prop, value, people, variant, fileUrl = (id) => `/api/attachments/${id}`, related = {}, rowHref = (id) => `/page/${id}` } = props;
  const wrapped = variant === "panel" || !!props.wrap;
  const wrap = wrapped ? "flex flex-wrap gap-1" : "flex gap-1 overflow-hidden whitespace-nowrap";
  // One-line values (texts, links): cut with an ellipsis, or on several lines.
  const clip = props.wrap ? WRAPPED : CLIP;
  const line = props.wrap ? "block whitespace-pre-wrap [overflow-wrap:anywhere]" : "block truncate";
  // In a table the grid is a single tab stop: the links of its cells are reached with the mouse.
  const linkTab = useContext(GridNavContext) ? -1 : undefined;
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) return variant === "panel" ? EMPTY : null;
  switch (prop.type) {
    case "title":
      return <span className="font-medium [overflow-wrap:anywhere]">{String(value)}</span>;
    case "checkbox":
      return <span>{value ? "☑" : "☐"}</span>;
    case "percent":
      if (prop.config.showAs === "bar") return <ProgressBar value={value as number} label={formatNumber(value as number, prop)} />;
      return <div className={`tabular-nums ${variant === "panel" ? "" : "text-right"}`}>{formatNumber(value as number, prop)}</div>;
    case "number":
    case "currency":
      return <div className={`tabular-nums ${variant === "panel" ? "" : "text-right"}`}>{formatNumber(value as number, prop)}</div>;
    case "unique_id":
      return <span className="tabular-nums text-neutral-500">{uniqueIdText(prop, value)}</span>;
    case "phone": {
      const href = phoneHref(String(value));
      return href ? (
        <a href={href} tabIndex={linkTab} title={String(value)} onClick={(e) => e.stopPropagation()} className={`${clip} ${LINK}`}>
          {String(value)}
        </a>
      ) : (
        <span title={String(value)} className={clip}>
          {String(value)}
        </span>
      );
    }
    case "date":
      return <span>{formatDate(value as DateValue)}</span>;
    case "created_time":
    case "last_edited_time":
      return <span className="text-neutral-500">{formatDateString(value as string)}</span>;
    case "url": {
      const href = linkHref(String(value));
      if (!href)
        return (
          <span title={String(value)} className={clip}>
            {String(value)}
          </span>
        );
      return (
        <a
          href={href}
          tabIndex={linkTab}
          title={String(value)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`${clip} ${LINK}`}
        >
          {String(value)}
        </a>
      );
    }
    case "email":
      return (
        <a href={`mailto:${value}`} tabIndex={linkTab} title={String(value)} onClick={(e) => e.stopPropagation()} className={`${clip} ${LINK}`}>
          {String(value)}
        </a>
      );
    case "select":
    case "status": {
      const o = prop.config.options?.find((x) => x.id === value);
      return o ? <OptionChip option={o} status={prop.type === "status"} /> : null;
    }
    case "multi_select":
      return (
        <div className={wrap}>
          {(value as string[]).map((id) => {
            const o = prop.config.options?.find((x) => x.id === id);
            return o ? <OptionChip key={id} option={o} /> : null;
          })}
        </div>
      );
    case "person":
    case "created_by":
    case "last_edited_by":
      return (
        <div className={wrap}>
          <PersonChips ids={value as string[]} people={people} />
        </div>
      );
    case "relation":
      return (
        <div className={wrap}>
          {(value as string[]).map((id) => (
            <Link
              key={id}
              to={rowHref(id)}
              tabIndex={linkTab}
              onClick={(e) => e.stopPropagation()}
              className={`flex max-w-full items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-xs underline-offset-2 hover:underline dark:bg-neutral-800 ${props.wrap ? "" : "truncate"}`}
            >
              {pageIcon(related[id]?.icon) ?? <FileText size={11} className="shrink-0" />}{" "}
              <span className={props.wrap ? "[overflow-wrap:anywhere]" : "truncate"}>{pageTitle(related[id]?.title ?? "")}</span>
            </Link>
          ))}
        </div>
      );
    case "formula": {
      const f = value as FormulaResult;
      switch (f.kind) {
        case "number":
          return <div className={`tabular-nums ${variant !== "panel" ? "text-right" : ""}`}>{formatNumber(f.value, numberFormatOf(prop))}</div>;
        case "boolean":
          return <span>{f.value ? "☑" : "☐"}</span>;
        case "date":
          return <span>{formatDateString(f.value)}</span>;
        case "list":
          return <span className={line}>{f.value.join(", ")}</span>;
        case "error":
          return (
            <span title={f.value} className={`${line} text-red-600 dark:text-red-400`}>
              ⚠ {f.value}
            </span>
          );
        default:
          return <span className={variant === "panel" ? "whitespace-pre-wrap" : line}>{f.value}</span>;
      }
    }
    case "rollup": {
      const r = value as RollupValue;
      const target = props.rollupTarget;
      if (r.kind === "list") {
        if (!target) return null;
        return (
          <div className={wrap}>
            {r.values.map((v, i) => (
              <span key={i} className={props.wrap ? "max-w-full [overflow-wrap:anywhere]" : "max-w-full truncate"}>
                <Display {...props} prop={target} value={v} variant="panel" />
              </span>
            ))}
          </div>
        );
      }
      const numeric = r.kind === "number" || r.kind === "count" || r.kind === "percent" || r.kind === "days";
      return <div className={`tabular-nums ${numeric && variant !== "panel" ? "text-right" : ""}`}>{formatCalc(r, target)}</div>;
    }
    case "file":
      return (
        <div className={wrap}>
          {(value as FileValue[]).map((f) => (
            <a
              key={f.id}
              href={fileUrl(f.id)}
              tabIndex={linkTab}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}
              className={`flex max-w-full items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-xs hover:underline dark:bg-neutral-800 ${props.wrap ? "[overflow-wrap:anywhere]" : "truncate"}`}
            >
              <Paperclip size={11} className="shrink-0" /> {f.name}
            </a>
          ))}
        </div>
      );
    default:
      return (
        <span title={props.wrap ? undefined : String(value)} className={line}>
          {String(value)}
        </span>
      );
  }
}

/**
 * Edits a cell in a text input over it. Enter saves and Escape cancels, both giving the focus back to the cell;
 * leaving the input saves too. `seed`: the character typed on the cell, which replaces its value.
 */
function InlineEditor({ prop, value, onChange, onDone, seed }: CellProps & { onDone: (refocus: boolean) => void; seed?: string }) {
  const isNumber = prop.type === "number" || prop.type === "currency" || prop.type === "percent";
  const initial = value === null || value === undefined ? "" : isNumber ? String(value).replace(".", ",") : String(value);
  const [text, setText] = useState(seed ?? initial);
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Once saved or cancelled, the blur of the input leaving the page saves nothing more.
  const finished = useRef(false);
  // Before the next key: typed quickly after the first one, it goes into the input too.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    // The caret after the text, to go on typing.
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const finish = (refocus: boolean) => {
    finished.current = true;
    onDone(refocus);
  };

  const commit = (refocus: boolean) => {
    if (finished.current) return;
    if (text === initial) return finish(refocus);
    if (isNumber) {
      const n = parseNumberInput(text);
      if (Number.isNaN(n)) return setInvalid(true);
      onChange(n);
    } else {
      onChange(prop.type === "title" ? text : text.trim() || null);
    }
    finish(refocus);
  };

  return (
    <input
      ref={input}
      type={prop.type === "email" ? "email" : prop.type === "phone" ? "tel" : "text"}
      inputMode={isNumber ? "decimal" : undefined}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        setInvalid(false);
      }}
      onBlur={() => commit(false)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          commit(true);
        }
        if (e.key === "Escape") {
          e.preventDefault();
          finish(true);
        }
        e.stopPropagation();
      }}
      title={invalid ? t("cell.invalidNumber") : undefined}
      className={`absolute inset-0 z-10 w-full bg-white px-2 outline-none ring-2 dark:bg-neutral-900 ${invalid ? "ring-red-500" : "ring-blue-400"} ${isNumber ? "text-right tabular-nums" : ""}`}
    />
  );
}

/** `seed`: a character typed on the cell, which starts an option search. `onDone`: closes the editor, back to the cell. */
function PopupEditor(props: CellProps & { seed?: string; onDone: () => void }) {
  const { prop, value, onChange, onCreateOption, onReorderOptions, seed, onDone } = props;
  if (prop.type === "select" || prop.type === "multi_select" || prop.type === "status") {
    const multi = prop.type === "multi_select";
    const selected = value === null || value === undefined ? [] : multi ? (value as string[]) : [value as string];
    return (
      <OptionPicker
        prop={prop}
        multi={multi}
        selected={selected}
        onChange={(ids) => onChange(multi ? (ids.length ? ids : null) : (ids[0] ?? null))}
        onCreate={onCreateOption}
        initialQuery={seed}
        onDone={onDone}
        onReorder={onReorderOptions}
      />
    );
  }
  if (prop.type === "relation") return <RelationPicker {...props} />;
  if (prop.type === "person") return <PersonPicker selected={(value as string[] | null) ?? []} onChange={(ids) => onChange(ids.length ? ids : null)} />;
  if (prop.type === "file") return <FileEditor {...props} />;
  if (prop.type === "date") return <DateEditor {...props} />;
  return null;
}

const dayPart = (v: string) => v.slice(0, 10);
const timePart = (v: string) => (v.length > 10 ? v.slice(11, 16) : "");
const join = (day: string, time: string, withTime: boolean) => (withTime && time ? `${day}T${time}` : day);

/** Start date, optional end date and optional times, like Notion's date picker. */
function DateEditor({ prop, value, onChange }: CellProps) {
  const current = value as DateValue | null;
  const [start, setStart] = useState(current?.start ? dayPart(current.start) : "");
  const [startTime, setStartTime] = useState(current?.start ? timePart(current.start) : "");
  const [hasEnd, setHasEnd] = useState(!!current?.end);
  const [end, setEnd] = useState(current?.end ? dayPart(current.end) : "");
  const [endTime, setEndTime] = useState(current?.end ? timePart(current.end) : "");
  const [withTime, setWithTime] = useState(!!prop.config.includeTime || timePart(current?.start ?? "") !== "" || timePart(current?.end ?? "") !== "");
  const first = useRef<HTMLInputElement>(null);
  // In a phone's sheet, nothing takes the focus: the phone's date picker only opens when a field is tapped.
  const inSheet = useInSheet();
  useEffect(() => {
    if (!inSheet) first.current?.focus();
  }, [inSheet]);

  const save = (next: { start: string; startTime: string; hasEnd: boolean; end: string; endTime: string; withTime: boolean }) => {
    if (!next.start) return onChange(null);
    const from = join(next.start, next.startTime, next.withTime);
    let to = next.hasEnd && next.end ? join(next.end, next.endTime, next.withTime) : null;
    // An end before the start is moved onto the start, as Notion does.
    if (to && to < from) {
      to = from;
      setEnd(next.start);
      setEndTime(next.startTime);
    }
    onChange({ start: from, end: to });
  };
  const state = { start, startTime, hasEnd, end, endTime, withTime };
  const update = (patch: Partial<typeof state>) => save({ ...state, ...patch });

  const input = `min-w-0 rounded border border-neutral-300 bg-transparent px-2 outline-none focus:border-blue-500 dark:border-neutral-700 dark:[color-scheme:dark] ${inSheet ? "min-h-11 py-2 text-base" : "py-1 text-sm"}`;
  const row = (
    label: string,
    day: string,
    time: string,
    setDay: (v: string) => void,
    setTime: (v: string) => void,
    key: "start" | "end",
    ref?: React.Ref<HTMLInputElement>,
  ) => (
    <label className={`flex items-center gap-2 text-neutral-500 ${inSheet ? "text-sm" : "text-xs"}`}>
      <span className={`shrink-0 ${inSheet ? "w-14" : "w-12"}`}>{label}</span>
      <input
        ref={ref}
        type="date"
        aria-label={label}
        value={day}
        onChange={(e) => {
          setDay(e.target.value);
          update({ [key]: e.target.value });
        }}
        className={`${input} flex-1`}
      />
      {withTime && (
        <input
          type="time"
          aria-label={key === "start" ? t("cell.startTime") : t("cell.endTime")}
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            update({ [key === "start" ? "startTime" : "endTime"]: e.target.value });
          }}
          className={`${input} ${inSheet ? "w-28" : "w-[6.5rem]"}`}
        />
      )}
    </label>
  );
  const toggle = (label: string, on: boolean, flip: () => void) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={flip}
      className={`flex w-full items-center justify-between rounded px-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${inSheet ? `${SHEET_ROW} text-base` : "py-1 text-sm"}`}
    >
      {label}
      <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? "bg-[#2383e2]" : "bg-neutral-300 dark:bg-neutral-600"}`}>
        <span className={`absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${on ? "translate-x-3" : ""}`} />
      </span>
    </button>
  );

  return (
    <div className="space-y-2 p-1" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
      {row(hasEnd ? t("cell.start") : t("cell.date"), start, startTime, setStart, setStartTime, "start", first)}
      {hasEnd && row(t("cell.end"), end, endTime, setEnd, setEndTime, "end")}
      <div className="border-t border-neutral-200 pt-1 dark:border-neutral-800">
        {toggle(t("cell.endDate"), hasEnd, () => {
          const next = !hasEnd;
          const nextEnd = next && !end ? start : end;
          setHasEnd(next);
          setEnd(nextEnd);
          update({ hasEnd: next, end: nextEnd });
        })}
        {toggle(t("cell.includeTime"), withTime, () => {
          setWithTime(!withTime);
          update({ withTime: !withTime });
        })}
        <button
          type="button"
          onClick={() => {
            setStart("");
            setStartTime("");
            setEnd("");
            setEndTime("");
            setHasEnd(false);
            onChange(null);
          }}
          className={`w-full rounded px-1 text-left text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${inSheet ? `${SHEET_ROW} text-base` : "py-1 text-sm"}`}
        >
          {t("cell.clearDate")}
        </button>
      </div>
    </div>
  );
}

function RelationPicker({ prop, value, onChange }: CellProps) {
  return <RelatedRowsPicker databaseId={prop.config.databaseId ?? ""} selected={(value as string[] | null) ?? []} onChange={onChange} />;
}

/** The rows of a relation's database, searched by title, to pick some (a cell, or several rows at once). */
export function RelatedRowsPicker({ databaseId, selected, onChange }: { databaseId: string; selected: string[]; onChange: (ids: string[]) => void }) {
  const target = useDatabase(databaseId);
  const [query, setQuery] = useState("");
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const rows = (target.data?.rows ?? []).filter((r) => norm(pageTitle(r.title)).includes(norm(query)));
  // Opened above the cell: the search input goes at the bottom, against the cell.
  const above = usePopoverSide() === "top";
  // In a phone's sheet: the search stays in sight (these lists are often long) but the keyboard only opens when it is tapped.
  const inSheet = useInSheet();
  return (
    <div className={above ? "flex flex-col-reverse" : undefined}>
      <input
        autoFocus={!inSheet}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("cell.searchIn", { title: pageTitle(target.data?.title ?? "") })}
        className={`${above ? "mt-1" : "mb-1"} w-full rounded border border-neutral-200 bg-transparent px-2 outline-none focus:border-neutral-400 dark:border-neutral-700 ${inSheet ? SHEET_SEARCH : "py-1.5"}`}
      />
      <div className={inSheet ? undefined : "max-h-64 overflow-y-auto"}>
        {target.isError && <p className="px-2 py-1 text-neutral-500">{t("cell.relatedUnavailable")}</p>}
        {rows.map((r) => (
          <button
            key={r.id}
            onClick={() => onChange(selected.includes(r.id) ? selected.filter((s) => s !== r.id) : [...selected, r.id])}
            className={`flex w-full items-center justify-between gap-2 rounded px-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${inSheet ? SHEET_ROW : "py-1.5"}`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {pageIcon(r.icon) ?? <FileText size={14} className="shrink-0 text-neutral-400" />}
              <span className="truncate">{pageTitle(r.title)}</span>
            </span>
            {selected.includes(r.id) && <Check size={inSheet ? 18 : 14} className="shrink-0" />}
          </button>
        ))}
        {target.data && !rows.length && <p className="px-2 py-1 text-neutral-500">{t("cell.noRows")}</p>}
      </div>
    </div>
  );
}

/**
 * People of a person cell. A name missing from the database's answer (someone just picked, before the server has
 * answered) is taken from the user directory already loaded by the picker: nothing is fetched here, so public pages,
 * which can't read the directory, keep the generic label.
 */
function PersonChips({ ids, people }: { ids: string[]; people: Record<string, string> }) {
  const directory = useUserDirectory(false);
  const nameOf = (id: string) => people[id] ?? directory.data?.find((u) => u.id === id)?.name ?? t("cell.unknownUser");
  return (
    <>
      {ids.map((id) => (
        <span key={id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs dark:bg-neutral-800">
          {nameOf(id)}
        </span>
      ))}
    </>
  );
}

export function PersonPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const users = useUserDirectory();
  const inSheet = useInSheet();
  return (
    <div className={inSheet ? undefined : "max-h-64 overflow-y-auto"}>
      {users.data?.map((u) => (
        <button
          key={u.id}
          onClick={() => onChange(selected.includes(u.id) ? selected.filter((s) => s !== u.id) : [...selected, u.id])}
          className={`flex w-full items-center justify-between gap-2 rounded px-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${inSheet ? SHEET_ROW : "py-1.5"}`}
        >
          <span className="truncate">{u.name}</span>
          {selected.includes(u.id) && <Check size={inSheet ? 18 : 14} className="shrink-0" />}
        </button>
      ))}
    </div>
  );
}

function FileEditor({ value, rowId, onChange }: CellProps) {
  const files = (value as FileValue[] | null) ?? [];
  const [busy, setBusy] = useState(false);
  // In a phone's sheet: finger-sized rows and buttons.
  const inSheet = useInSheet();
  const row = `flex w-full items-center gap-2 rounded px-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 ${inSheet ? SHEET_ROW : "py-1.5"}`;
  const iconButton = `text-neutral-400 hover:text-red-600 ${inSheet ? "flex size-10 items-center justify-center" : ""}`;
  const icon = inSheet ? 18 : 14;
  return (
    <div className="space-y-1">
      {files.map((f) => (
        <div
          key={f.id}
          className={`flex items-center justify-between gap-2 rounded px-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${inSheet ? "min-h-11 py-0.5" : "py-1"}`}
        >
          <a href={`/api/attachments/${f.id}`} target="_blank" rel="noopener" className="truncate hover:underline">
            {f.name}
          </a>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Out of the cell (the file stays), or deleted for good (the file goes, if nothing else shows it). */}
            <button
              onClick={() => onChange(files.filter((x) => x.id !== f.id))}
              title={t("common.remove")}
              aria-label={t("common.remove")}
              className={iconButton}
            >
              <X size={icon} />
            </button>
            <button
              onClick={() =>
                void deleteFile(f.id, rowId, { name: f.name, confirm: "cell.deleteFileConfirm" }).then(
                  (ok) => ok && onChange(files.filter((x) => x.id !== f.id)),
                )
              }
              title={t("cell.deleteFile")}
              aria-label={t("cell.deleteFile")}
              className={iconButton}
            >
              <FileX size={icon} />
            </button>
          </div>
        </div>
      ))}
      <button
        disabled={busy}
        onClick={async () => {
          const picked = await pickFiles("*/*");
          if (!picked.length) return;
          setBusy(true);
          try {
            const uploaded = await Promise.all(picked.map((f) => uploadFile(rowId, f)));
            onChange([...files, ...uploaded.map((u) => ({ id: u.id, name: u.filename }))]);
          } catch (err) {
            alert(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
        className={row}
      >
        <Upload size={icon} /> {busy ? t("common.uploading") : t("cell.addFile")}
      </button>
      {fileSources().map((source) => (
        <button
          key={source.label}
          disabled={busy}
          onClick={async () => {
            try {
              const picked = (await source.pick({ pageId: rowId, multiple: true })) ?? [];
              if (picked.length) onChange([...files, ...picked.map((u) => ({ id: u.id, name: u.filename }))]);
            } catch (err) {
              alert(err instanceof Error ? err.message : String(err));
            }
          }}
          className={row}
        >
          <span className="w-3.5 text-center leading-none">{source.icon ?? "📁"}</span> {t("cell.addFileFrom", { source: source.label })}
        </button>
      ))}
    </div>
  );
}
