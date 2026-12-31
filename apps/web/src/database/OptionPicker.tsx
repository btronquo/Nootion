import { useEffect, useId, useRef, useState } from "react";
import { Check, GripVertical, Plus } from "lucide-react";
import { OPTION_COLORS, STATUS_GROUPS, orderedOptions, statusGroupOf, type DatabaseProperty, type SelectOption, type StatusGroup } from "@nootion/shared";
import { OPTION_CLASSES } from "./format";
import { t } from "@nootion/shared";
import { randomId } from "../lib/browser";
import { usePopoverSide } from "./Popover";
import { useInSheet } from "./BottomSheet";
import { pinnedFirst, placeOption, startIndex } from "./optionOrder";
import { useOptionDrag } from "./useOptionDrag";

/** An option's pill; a status shows a dot before its name, like Notion, filled as the work advances. */
export function OptionChip({ option, status }: { option: SelectOption; status?: boolean }) {
  if (!status) return <span className={`inline-block max-w-full truncate rounded px-1.5 py-0.5 text-xs ${OPTION_CLASSES[option.color]}`}>{option.name}</span>;
  const group = statusGroupOf(option);
  const dot = group === "done" ? "bg-current" : group === "in_progress" ? "bg-current opacity-60" : "border border-current opacity-70";
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs ${OPTION_CLASSES[option.color]}`}>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
      <span className="truncate">{option.name}</span>
    </span>
  );
}

export const statusGroupLabel = (g: StatusGroup) => t(`status.group.${g}`);

/** A row of a picker in a phone's bottom sheet: a finger-sized touch target. */
export const SHEET_ROW = "min-h-11 py-2";
/** The search field of a picker in a phone's bottom sheet. */
export const SHEET_SEARCH = "py-2.5 text-base";
/** In a phone's sheet, the search is only shown from this many options: a handful never needs a filter. */
export const SHEET_SEARCH_FROM = 9;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Choose (or create) one or several options of a select column. */
export function OptionPicker({
  prop,
  selected,
  multi,
  onChange,
  onCreate,
  initialQuery = "",
  onDone,
  onReorder,
}: {
  prop: DatabaseProperty;
  selected: string[];
  multi: boolean;
  onChange: (ids: string[]) => void;
  /** Absent: only existing options can be picked (a locked database). */
  onCreate?: (name: string) => Promise<SelectOption>;
  /** The search to open with: a character typed on the cell. */
  initialQuery?: string;
  /** Single choice: called once Enter has picked an option, to close the picker. */
  onDone?: () => void;
  /** Present: options can be dragged to another place (with a mouse, and not while searching). Saves the column's options. */
  onReorder?: (options: SelectOption[]) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  // In a phone's sheet: no keyboard on opening. The search is shown for a long list (unfocused), or once "New option" is tapped.
  const inSheet = useInSheet();
  const [searching, setSearching] = useState(false);
  // The selection as the picker opened: those options lead a multi-select list, and stay put while they are ticked.
  const [pinned] = useState(() => (multi ? selected : []));
  const status = prop.type === "status";
  const options = pinnedFirst(orderedOptions(prop), pinned);
  const filtered = options.filter((o) => norm(o.name).includes(norm(query)));
  const exact = options.find((o) => norm(o.name) === norm(query));
  const groups = status ? STATUS_GROUPS.map((g) => ({ g, list: filtered.filter((o) => statusGroupOf(o) === g) })) : [{ g: null, list: filtered }];
  // What the arrow keys walk through, in the order shown, the "create" row last.
  const visible = groups.flatMap(({ list }) => list);
  const canCreate = !!query.trim() && !exact && !!onCreate;
  const count = visible.length + (canCreate ? 1 : 0);
  const [active, setActive] = useState(() =>
    initialQuery
      ? startIndex(
          options.filter((o) => norm(o.name).includes(norm(initialQuery))),
          options.find((o) => norm(o.name) === norm(initialQuery))?.id,
        )
      : 0,
  );
  const current = Math.min(active, count - 1);
  // Opened above the cell: the input goes at the bottom, against the cell, and the options above it.
  const above = usePopoverSide() === "top";
  const listRef = useRef<HTMLDivElement>(null);
  const stored = prop.config.options ?? [];
  const draggable = !!onReorder && !query && stored.length > 1;
  const pinnedSet = new Set(pinned);
  const { dragging, startDrag } = useOptionDrag(listRef, stored.map((o) => `${o.id}:${statusGroupOf(o)}`).join(), (id, place) => {
    const next = placeOption(stored, status, id, place);
    if (next === stored || !onReorder) return false;
    onReorder(next);
    return true;
  });
  const uid = useId();
  const showSearch = !inSheet || searching || !!query || options.length >= SHEET_SEARCH_FROM;
  // Without a search in sight, a row offers to create an option: it shows the search, focused, to type its name.
  const offerNew = inSheet && !showSearch && !!onCreate;

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const toggle = (id: string) => {
    if (multi) onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
    else onChange(selected[0] === id ? [] : [id]);
  };

  /** Whether an option was picked (or created). */
  const create = async () => {
    if (!onCreate) return false;
    const o = await onCreate(query.trim());
    onChange(multi ? [...selected, o.id] : [o.id]);
    setQuery("");
    setActive(0);
    return true;
  };

  /** Whether an option was picked; a created one once it exists. */
  const pick = (i: number): boolean | Promise<boolean> => {
    const o = visible[i];
    if (o) {
      toggle(o.id);
      // After a search, back to the full list from the top; otherwise the highlight stays, to tick the next one.
      if (query) {
        setQuery("");
        setActive(0);
      }
      return true;
    }
    if (canCreate) return create();
    return false;
  };

  // In a sheet there is no highlight to move with the arrow keys: a finger taps the row it wants.
  const rowClass = (i: number) =>
    `flex w-full items-center rounded px-2 text-left ${inSheet ? `${SHEET_ROW} active:bg-neutral-100 dark:active:bg-neutral-800` : `py-1 ${i === current ? "bg-neutral-100 dark:bg-neutral-800" : ""}`}`;

  return (
    <div className={above ? "flex flex-col-reverse" : undefined}>
      {showSearch && (
        <input
          autoFocus={!inSheet || searching}
          value={query}
          onChange={(e) => {
            const q = e.target.value;
            setQuery(q);
            const match = options.find((o) => norm(o.name) === norm(q));
            setActive(
              startIndex(
                options.filter((o) => norm(o.name).includes(norm(q))),
                match?.id,
              ),
            );
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (count) setActive((current + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
            } else if (e.key === "Enter" && count) {
              const chosen = pick(current);
              // A single choice is made: back to the cell, as in a spreadsheet.
              if (!multi && onDone)
                void Promise.resolve(chosen).then(
                  (ok) => ok && onDone(),
                  () => undefined,
                );
            } else return;
            e.preventDefault();
          }}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          autoComplete="off"
          role="combobox"
          aria-expanded
          aria-controls={`${uid}-list`}
          aria-activedescendant={count ? `${uid}-${current}` : undefined}
          placeholder={multi ? t("option.searchMany") : t("option.searchOne")}
          className={`${above ? "mt-1" : "mb-1"} w-full rounded border border-neutral-200 bg-transparent px-2 outline-none focus:border-neutral-400 dark:border-neutral-700 ${inSheet ? SHEET_SEARCH : "py-1.5"}`}
        />
      )}
      <div
        ref={listRef}
        id={`${uid}-list`}
        role="listbox"
        aria-multiselectable={multi || undefined}
        // In a sheet, the sheet scrolls: the list takes its whole height.
        className={inSheet ? undefined : "max-h-64 overflow-y-auto"}
      >
        {groups.map(
          ({ g, list }) =>
            (!g || list.length > 0) && (
              <div key={g ?? "all"} role="presentation">
                {g && (
                  <p data-drag-item data-drag-group={g} className="px-2 pb-0.5 pt-1.5 text-xs text-neutral-500">
                    {statusGroupLabel(g)}
                  </p>
                )}
                {list.map((o) => {
                  const i = visible.indexOf(o);
                  return (
                    <div
                      key={o.id}
                      role="presentation"
                      data-drag-item
                      data-drag-id={o.id}
                      // The options ticked as a multi-select opened stay first: each part is reordered on its own.
                      data-drag-segment={pinnedSet.has(o.id) ? "pinned" : undefined}
                      className="relative flex items-center rounded"
                    >
                      {draggable && (
                        // Always shown, as in Notion, with a mouse only: on a touch screen the column's settings have arrows instead.
                        <span
                          title={dragging ? undefined : t("option.drag")}
                          onPointerDown={(e) => startDrag(e, o.id)}
                          onMouseDown={(e) => e.preventDefault()}
                          className="absolute left-0 z-10 flex h-full cursor-grab touch-none items-center text-neutral-300 hover:text-neutral-600 active:cursor-grabbing pointer-coarse:hidden dark:text-neutral-600 dark:hover:text-neutral-300"
                        >
                          <GripVertical size={14} />
                        </span>
                      )}
                      <button
                        id={`${uid}-${i}`}
                        data-index={i}
                        role="option"
                        aria-selected={selected.includes(o.id)}
                        tabIndex={-1}
                        onMouseMove={() => !dragging && i !== current && setActive(i)}
                        onClick={() => {
                          toggle(o.id);
                          // In a sheet, a single choice is made with one tap: the sheet closes, as Enter does on a computer.
                          if (inSheet && !multi) onDone?.();
                        }}
                        className={`${rowClass(i)} justify-between gap-2 ${draggable ? "pl-4" : ""}`}
                      >
                        <OptionChip option={o} status={status} />
                        {selected.includes(o.id) && <Check size={inSheet ? 18 : 14} className="shrink-0" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            ),
        )}
        {canCreate && (
          <button
            id={`${uid}-${visible.length}`}
            data-index={visible.length}
            role="option"
            aria-selected={false}
            tabIndex={-1}
            onMouseMove={() => visible.length !== current && setActive(visible.length)}
            onClick={() =>
              void create().then((ok) => {
                // A single choice, made in a sheet: the sheet closes, as after a tap on an option.
                if (ok && inSheet && !multi) onDone?.();
              })
            }
            className={`${rowClass(visible.length)} gap-2`}
          >
            <Plus size={14} /> {t("option.create", { name: query.trim() })}
          </button>
        )}
        {offerNew && (
          <button type="button" onClick={() => setSearching(true)} className={`${rowClass(-1)} gap-2 text-neutral-500`}>
            <Plus size={16} /> {t("option.new")}
          </button>
        )}
        {!filtered.length && !query && !offerNew && <p className="px-2 py-1 text-neutral-500">{t("option.none")}</p>}
      </div>
    </div>
  );
}

export function newOption(name: string, existing: SelectOption[], group?: StatusGroup): SelectOption {
  return { id: randomId().slice(0, 8), name, color: OPTION_COLORS[(existing.length + 1) % OPTION_COLORS.length], ...(group ? { group } : {}) };
}
