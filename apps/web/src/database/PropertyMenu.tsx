import { useMemo, useRef, useState } from "react";
import { ArrowLeftToLine, ArrowRightLeft, ArrowRightToLine, ChevronDown, ChevronUp, Copy, EyeOff, GripVertical, Info, Pin, PinOff, Plus, Trash2, WrapText, X } from "lucide-react";
import {
  buttonConfigSchema,
  emptyButtonConfig,
  calcLabel,
  type CalcFunction,
  t,
  CREATABLE_TYPES,
  OPTION_COLORS,
  STATUS_GROUPS,
  STRUCTURAL_TYPES,
  hasOptions,
  statusGroupOf,
  type SelectOption,
  type StatusGroup,
  FUNCTIONS,
  FormulaError,
  calcFunctionsFor,
  formulaReferences,
  parseFormula,
  type DatabaseProperty,
  type OptionColor,
  type PropertyConfig,
  type PropertyType,
  PROPERTY_VISIBILITIES,
  PROPERTY_DESCRIPTION_MAX,
  CURRENCIES,
  type PropertyVisibility,
} from "@nootion/shared";
import { colorLabel, OPTION_CLASSES, typeLabel } from "./format";
import { useSession } from "../lib/session";
import { useDatabase } from "./hooks";
import { canMove, moveOption, placeOption } from "./optionOrder";
import { useOptionDrag } from "./useOptionDrag";
import { pageTitle } from "../lib/tree";
import { ButtonEditor } from "../buttons/ButtonEditor";
import { newOption, statusGroupLabel } from "./OptionPicker";
import { askConfirm } from "../lib/confirm";
import { api } from "../lib/api";
import { visibilityLabel } from "./propertyVisibility";

/**
 * Asks before changing a column's type. The server first counts, without changing anything, the values it couldn't
 * convert: if some would be erased, the question says how many, so that nobody loses a column by surprise.
 */
async function confirmTypeChange(databaseId: string, prop: DatabaseProperty, next: PropertyType): Promise<boolean> {
  const name = prop.name;
  const type = typeLabel(next);
  const impact = await api<{ rows: number; cleared: number; converted: number }>(`/databases/${databaseId}/properties/${prop.id}`, {
    method: "PATCH",
    body: { type: next, dryRun: true },
  }).catch(() => null);
  if (!impact?.cleared) return askConfirm(t("property.confirmType", { name, type }));
  return askConfirm(t("property.confirmTypeClears", { name, type, count: impact.cleared, total: impact.cleared + impact.converted }), { danger: true });
}

/** Settings of a column: name, description, type, type options, wrap, hide, delete. */
export function PropertyMenu({
  prop,
  properties,
  databaseId,
  onRename,
  onChangeType,
  onChangeConfig,
  onHide,
  wrapped,
  onWrap,
  frozen,
  onFreeze,
  onInsert,
  onDuplicate,
  onDelete,
}: {
  prop: DatabaseProperty;
  /** Every column of the database (rollups pick one of its relations). */
  properties: DatabaseProperty[];
  databaseId: string;
  onRename: (name: string) => void;
  onChangeType: (type: PropertyType) => void;
  onChangeConfig: (config: PropertyConfig) => void;
  onHide?: () => void;
  /** Present (a table's column): whether the column's values go on several lines in this view. */
  wrapped?: boolean;
  onWrap?: (wrap: boolean) => void;
  /** Present (a table's column): whether the columns up to this one stay in view, and the item that changes it. */
  frozen?: boolean;
  onFreeze?: (freeze: boolean) => void;
  /** Present: adds a column beside this one. */
  onInsert?: (side: "left" | "right") => void;
  /** Present: copies the column, with its values. */
  onDuplicate?: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(prop.name);
  // The description's box is open when there is one, or once the ⓘ beside the name is clicked.
  const [describing, setDescribing] = useState(!!prop.config.description);
  const [buttonEditor, setButtonEditor] = useState(false);
  const commitName = () => name.trim() && name.trim() !== prop.name && onRename(name.trim());
  const isNumeric = prop.type === "number" || prop.type === "currency" || prop.type === "percent" || prop.type === "formula";
  const isCurrency = prop.type === "currency" || (prop.type === "formula" && prop.config.formulaFormat === "currency");
  // A code given over the API, not in the list, stays offered.
  const currency = prop.config.currency ?? "EUR";
  const currencies: readonly string[] = (CURRENCIES as readonly string[]).includes(currency) ? CURRENCIES : [currency, ...CURRENCIES];
  const field = "w-full rounded border border-neutral-200 bg-transparent px-2 py-1 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";

  return (
    <div className="space-y-2 p-1">
      <div className="relative">
        <input
          autoFocus
          aria-label={t("property.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === "Enter" && commitName()}
          className={`${field} pr-7`}
        />
        <button
          type="button"
          title={t("property.addDescription")}
          aria-label={t("property.addDescription")}
          aria-expanded={describing}
          onClick={() => setDescribing((d) => !d)}
          className={`absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${describing || prop.config.description ? "text-blue-600 dark:text-blue-400" : "text-neutral-400"}`}
          data-property-description-toggle
        >
          <Info size={14} />
        </button>
      </div>
      {describing && <DescriptionEditor prop={prop} onChange={onChangeConfig} field={field} />}
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("property.type")}</span>
        <select
          aria-label={t("property.type")}
          className={field}
          value={prop.type}
          disabled={prop.type === "title" || STRUCTURAL_TYPES.includes(prop.type)}
          onChange={(e) => {
            const next = e.target.value as PropertyType;
            void confirmTypeChange(databaseId, prop, next).then((ok) => ok && onChangeType(next));
          }}
        >
          {(prop.type === "title" || STRUCTURAL_TYPES.includes(prop.type) ? [prop.type] : CREATABLE_TYPES.filter((t) => !STRUCTURAL_TYPES.includes(t))).map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
      </label>

      {prop.type === "button" && (
        <button type="button" className={`${field} text-left hover:bg-neutral-50 dark:hover:bg-neutral-800`} onClick={() => setButtonEditor(true)} data-configure-button>
          {t("button.configure")}…
        </button>
      )}
      {buttonEditor && (
        <ButtonEditor
          initial={buttonConfigSchema.safeParse(prop.config.button ?? {}).data ?? emptyButtonConfig()}
          pageId={null}
          rowDatabaseId={databaseId}
          defaultLabel={prop.name}
          onClose={() => setButtonEditor(false)}
          onSave={(button) => {
            onChangeConfig({ ...prop.config, button });
            setButtonEditor(false);
          }}
        />
      )}
      {prop.type === "formula" && <FormulaEditor prop={prop} properties={properties} onChange={onChangeConfig} field={field} />}
      {isCurrency && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.currency")}</span>
          <select className={field} value={currency} onChange={(e) => onChangeConfig({ ...prop.config, currency: e.target.value })}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      {isNumeric && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{prop.type === "formula" ? t("property.decimalsFormula") : t("property.decimals")}</span>
          <select
            className={field}
            value={prop.config.decimals ?? ""}
            onChange={(e) => onChangeConfig({ ...prop.config, decimals: e.target.value === "" ? undefined : Number(e.target.value) })}
          >
            <option value="">{t("property.decimalsAuto")}</option>
            {[0, 1, 2, 3, 4].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      )}
      {prop.type === "percent" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.showAs")}</span>
          <select
            className={field}
            value={prop.config.showAs ?? "number"}
            onChange={(e) => onChangeConfig({ ...prop.config, showAs: e.target.value === "bar" ? "bar" : undefined })}
          >
            <option value="number">{t("property.showAsNumber")}</option>
            <option value="bar">{t("property.showAsBar")}</option>
          </select>
        </label>
      )}
      {prop.type === "unique_id" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.prefix")}</span>
          <input
            className={field}
            defaultValue={prop.config.prefix ?? ""}
            maxLength={20}
            placeholder="TASK"
            onBlur={(e) => {
              const prefix = e.target.value.replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 20);
              e.target.value = prefix;
              if (prefix !== (prop.config.prefix ?? "")) onChangeConfig({ ...prop.config, prefix: prefix || undefined });
            }}
          />
          <span className="mt-0.5 block text-xs text-neutral-500">{t("property.prefixHelp")}</span>
        </label>
      )}
      {prop.type === "relation" && <RelationInfo prop={prop} />}
      {prop.type === "rollup" && <RollupSettings prop={prop} properties={properties} onChange={onChangeConfig} field={field} />}
      {prop.type === "date" && (
        <label className="flex items-center gap-2 px-1">
          <input type="checkbox" checked={!!prop.config.includeTime} onChange={(e) => onChangeConfig({ ...prop.config, includeTime: e.target.checked })} />
          {t("property.includeTime")}
        </label>
      )}
      {prop.type === "file" && (
        <label className="flex items-start gap-2 px-1" data-cover-property>
          <input
            type="checkbox"
            className="mt-1"
            checked={!!prop.config.cover}
            onChange={(e) => {
              const { cover: _old, ...rest } = prop.config;
              onChangeConfig(e.target.checked ? { ...rest, cover: true } : rest);
            }}
          />
          <span>
            {t("property.useAsCover")}
            <span className="block text-xs text-neutral-500">{t("property.useAsCoverHelp")}</span>
          </span>
        </label>
      )}
      {hasOptions(prop.type) && <OptionsEditor prop={prop} onChange={onChangeConfig} />}
      {prop.type !== "title" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rowProps.visibility.title")}</span>
          <select
            className={field}
            value={prop.config.pageVisibility ?? "always"}
            onChange={(e) => {
              const { pageVisibility: _old, ...rest } = prop.config;
              const v = e.target.value as PropertyVisibility;
              onChangeConfig(v === "always" ? rest : { ...rest, pageVisibility: v });
            }}
            data-page-visibility
          >
            {PROPERTY_VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {visibilityLabel(v)}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="border-t border-neutral-200 pt-1 dark:border-neutral-700">
        {onWrap && (
          <button
            onClick={() => onWrap(!wrapped)}
            aria-pressed={!!wrapped}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            data-wrap-column
          >
            <WrapText size={14} /> {wrapped ? t("property.unwrap") : t("property.wrap")}
          </button>
        )}
        {onFreeze && (
          <button
            onClick={() => onFreeze(!frozen)}
            aria-pressed={!!frozen}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            data-freeze-column
          >
            {frozen ? <PinOff size={14} /> : <Pin size={14} />} {frozen ? t("property.unfreeze") : t("property.freeze")}
          </button>
        )}
        {onHide && (
          <button onClick={onHide} className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <EyeOff size={14} /> {t("property.hideInView")}
          </button>
        )}
        {onInsert && (
          <>
            <button
              onClick={() => onInsert("left")}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              data-insert-column="left"
            >
              <ArrowLeftToLine size={14} /> {t("property.insertLeft")}
            </button>
            <button
              onClick={() => onInsert("right")}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              data-insert-column="right"
            >
              <ArrowRightToLine size={14} /> {t("property.insertRight")}
            </button>
          </>
        )}
        {onDuplicate && prop.type !== "title" && (
          <button
            onClick={onDuplicate}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            data-duplicate-column
          >
            <Copy size={14} /> {t("property.duplicate")}
          </button>
        )}
        {prop.type !== "title" && (
          <button
            onClick={() => void askConfirm(t("property.confirmDelete", { name: prop.name }), { danger: true }).then((ok) => ok && onDelete())}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
          >
            <Trash2 size={14} /> {t("property.delete")}
          </button>
        )}
      </div>
    </div>
  );
}

/** The description of a column, saved when the box is left (empty: no description). */
function DescriptionEditor({ prop, onChange, field }: { prop: DatabaseProperty; onChange: (config: PropertyConfig) => void; field: string }) {
  const [text, setText] = useState(prop.config.description ?? "");
  const save = () => {
    const description = text.trim();
    if (description === (prop.config.description ?? "")) return;
    const { description: _old, ...rest } = prop.config;
    onChange(description ? { ...rest, description } : rest);
  };
  return (
    <textarea
      aria-label={t("property.description")}
      placeholder={t("property.descriptionPlaceholder")}
      value={text}
      maxLength={PROPERTY_DESCRIPTION_MAX}
      rows={2}
      autoFocus={!prop.config.description}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        // Enter saves, Shift+Enter goes to the next line.
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          save();
        }
      }}
      className={`${field} resize-y text-xs`}
      data-property-description
    />
  );
}

/**
 * Options of a select, multi-select or status column: color, name, order, delete; a status's by category.
 * The order is changed with the arrows (keyboard, touch) or by dragging the grip (computer).
 */
function OptionsEditor({ prop, onChange }: { prop: DatabaseProperty; onChange: (config: PropertyConfig) => void }) {
  const options = prop.config.options ?? [];
  const status = prop.type === "status";
  const listRef = useRef<HTMLDivElement>(null);
  const set = (next: SelectOption[]) => onChange({ ...prop.config, options: next });
  const patch = (id: string, change: Partial<SelectOption>) => set(options.map((x) => (x.id === id ? { ...x, ...change } : x)));
  const move = (id: string, delta: -1 | 1) => {
    const next = moveOption(options, status, id, delta);
    if (next !== options) set(next);
  };
  const { dragging, startDrag } = useOptionDrag(
    listRef,
    options.map((o) => `${o.id}:${statusGroupOf(o)}`).join(),
    (id, place) => {
      const next = placeOption(options, status, id, place);
      if (next === options) return false;
      set(next);
      return true;
    },
  );
  const arrow = (o: SelectOption, delta: -1 | 1) => {
    const label = t(delta < 0 ? "option.moveUp" : "option.moveDown", { name: o.name });
    return (
      <button
        title={label}
        aria-label={label}
        disabled={!canMove(options, status, o.id, delta)}
        onClick={() => move(o.id, delta)}
        className="shrink-0 rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
      >
        {delta < 0 ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
    );
  };
  const row = (o: SelectOption) => (
    <div key={o.id} data-drag-item data-drag-id={o.id} className="flex items-center gap-1 rounded">
      {options.length > 1 && (
        // Dragging works with a mouse; on a touch screen the arrows do the same.
        <span
          title={dragging ? undefined : t("option.drag")}
          onPointerDown={(e) => startDrag(e, o.id)}
          onMouseDown={(e) => e.preventDefault()}
          className="flex shrink-0 cursor-grab touch-none text-neutral-300 hover:text-neutral-500 active:cursor-grabbing pointer-coarse:hidden dark:text-neutral-600 dark:hover:text-neutral-400"
        >
          <GripVertical size={13} />
        </span>
      )}
      <select
        aria-label={t("option.colorOf", { name: o.name })}
        value={o.color}
        onChange={(e) => patch(o.id, { color: e.target.value as OptionColor })}
        className={`w-20 shrink-0 rounded px-1 py-0.5 text-xs ${OPTION_CLASSES[o.color]}`}
      >
        {OPTION_COLORS.map((c) => (
          <option key={c} value={c}>
            {colorLabel(c)}
          </option>
        ))}
      </select>
      <input
        defaultValue={o.name}
        aria-label={t("option.name")}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v && v !== o.name) patch(o.id, { name: v });
        }}
        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 hover:border-neutral-200 focus:border-neutral-400 dark:hover:border-neutral-700"
      />
      {status && (
        // A small icon over an invisible list: moves the option to another category.
        <span title={t("status.groupOf", { name: o.name })} className="relative flex shrink-0 rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800">
          <ArrowRightLeft size={13} />
          <select
            aria-label={t("status.groupOf", { name: o.name })}
            value={statusGroupOf(o)}
            onChange={(e) => patch(o.id, { group: e.target.value as StatusGroup })}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {STATUS_GROUPS.map((g) => (
              <option key={g} value={g}>
                {statusGroupLabel(g)}
              </option>
            ))}
          </select>
        </span>
      )}
      {options.length > 1 && (
        <span className="flex shrink-0">
          {arrow(o, -1)}
          {arrow(o, 1)}
        </span>
      )}
      <button
        title={t("option.delete")}
        className="text-neutral-400 hover:text-red-600"
        onClick={() => void askConfirm(t("option.confirmDelete", { name: o.name }), { danger: true }).then((ok) => ok && set(options.filter((x) => x.id !== o.id)))}
      >
        <X size={14} />
      </button>
    </div>
  );
  return (
    <div>
      <span className="mb-0.5 block text-xs text-neutral-500">{t("property.options")}</span>
      <div ref={listRef} className="max-h-72 space-y-1 overflow-y-auto">
        {status
          ? STATUS_GROUPS.map((g) => (
              <div key={g} className="space-y-1 pb-1">
                <div data-drag-item data-drag-group={g} className="flex items-center justify-between px-1 pt-1 text-xs font-medium text-neutral-500">
                  {statusGroupLabel(g)}
                  <button
                    title={t("status.addOption")}
                    aria-label={`${t("status.addOption")} (${statusGroupLabel(g)})`}
                    className="rounded p-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    onClick={() => set([...options, newOption(t("status.newOption"), options, g)])}
                  >
                    <Plus size={12} />
                  </button>
                </div>
                {options.filter((o) => statusGroupOf(o) === g).map(row)}
              </div>
            ))
          : options.map(row)}
        {!status && !options.length && <p className="px-1 text-xs text-neutral-500">{t("option.help")}</p>}
      </div>
    </div>
  );
}

function RelationInfo({ prop }: { prop: DatabaseProperty }) {
  const target = useDatabase(prop.config.databaseId ?? "");
  return (
    <p className="px-1 text-xs text-neutral-500">
      {t("relation.linkedTo")}{" "}
      <span className="font-medium text-neutral-700 dark:text-neutral-200">{target.data ? pageTitle(target.data.title) : t("relation.unavailable")}</span>
      {prop.config.twinPropertyId ? t("relation.twoWay") : t("relation.oneWay")}
    </p>
  );
}

function RollupSettings({
  prop,
  properties,
  onChange,
  field,
}: {
  prop: DatabaseProperty;
  properties: DatabaseProperty[];
  onChange: (config: PropertyConfig) => void;
  field: string;
}) {
  const relations = properties.filter((p) => p.type === "relation");
  const relation = relations.find((p) => p.id === prop.config.relationPropertyId);
  const target = useDatabase(relation?.config.databaseId ?? "");
  const targets = (target.data?.properties ?? []).filter((p) => p.type !== "relation" && p.type !== "rollup");
  const targetProp = targets.find((p) => p.id === prop.config.targetPropertyId);
  const functions = targetProp ? ["show_original", ...calcFunctionsFor(targetProp.type)] : [];
  if (!relations.length) return <p className="px-1 text-xs text-neutral-500">{t("rollup.needsRelation")}</p>;
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("type.relation")}</span>
        <select
          aria-label={t("rollup.relationLabel")}
          className={field}
          value={prop.config.relationPropertyId ?? ""}
          onChange={(e) => onChange({ ...prop.config, relationPropertyId: e.target.value, targetPropertyId: undefined, rollupFunction: undefined })}
        >
          <option value="">{t("common.choose")}</option>
          {relations.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {relation && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rollup.property")}</span>
          <select
            aria-label={t("rollup.propertyLabel")}
            className={field}
            value={prop.config.targetPropertyId ?? ""}
            onChange={(e) => onChange({ ...prop.config, targetPropertyId: e.target.value, rollupFunction: prop.config.rollupFunction ?? "show_original" })}
          >
            <option value="">{t("common.choose")}</option>
            {targets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {targetProp && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rollup.calc")}</span>
          <select
            aria-label={t("rollup.calcLabel")}
            className={field}
            value={prop.config.rollupFunction ?? "show_original"}
            onChange={(e) => onChange({ ...prop.config, rollupFunction: e.target.value })}
          >
            {functions.map((f) => (
              <option key={f} value={f}>
                {f === "show_original" ? t("rollup.showOriginal") : calcLabel(f as CalcFunction)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

const FORMATS = ["number", "currency", "percent"] as const;

/** Problem in a formula as typed, checked in the browser before saving. */
function formulaProblem(expression: string, properties: DatabaseProperty[]): string | null {
  if (!expression.trim()) return null;
  try {
    const names = new Set(properties.map((p) => p.name));
    const unknown = formulaReferences(parseFormula(expression)).find((n) => !names.has(n));
    return unknown ? t("formula.error.unknownColumn", { name: unknown }) : null;
  } catch (e) {
    if (e instanceof FormulaError) return e.position !== undefined ? t("formula.error.atChar", { message: e.message, position: e.position + 1 }) : e.message;
    throw e;
  }
}

function FormulaEditor({
  prop,
  properties,
  onChange,
  field,
}: {
  prop: DatabaseProperty;
  properties: DatabaseProperty[];
  onChange: (config: PropertyConfig) => void;
  field: string;
}) {
  const defaultCurrency = useSession().user?.defaultCurrency ?? "EUR";
  const [expression, setExpression] = useState(prop.config.expression ?? "");
  const [help, setHelp] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const problem = useMemo(() => formulaProblem(expression, properties), [expression, properties]);
  const dirty = expression !== (prop.config.expression ?? "");
  const columns = properties.filter((p) => p.id !== prop.id);

  const insert = (text: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? expression.length;
    const end = el?.selectionEnd ?? expression.length;
    setExpression(expression.slice(0, start) + text + expression.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("type.formula")}</span>
        <textarea
          ref={area}
          aria-label={t("formula.expression")}
          value={expression}
          onChange={(e) => setExpression(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !problem) onChange({ ...prop.config, expression });
          }}
          rows={3}
          spellCheck={false}
          placeholder={'prop("Montant") * 1.2'}
          className={`${field} font-mono text-xs`}
        />
      </label>
      {problem ? <p className="px-1 text-xs text-red-600 dark:text-red-400">{problem}</p> : null}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setHelp(!help)} className="text-xs text-blue-600 hover:underline dark:text-blue-400">
          {help ? t("formula.hideHelp") : t("formula.showHelp")}
        </button>
        <button
          type="button"
          disabled={!dirty || !!problem}
          onClick={() => onChange({ ...prop.config, expression })}
          className="rounded bg-neutral-900 px-3 py-1 text-xs text-white enabled:hover:bg-neutral-700 disabled:opacity-40 dark:bg-white dark:text-neutral-900"
        >
          {t("formula.save")}
        </button>
      </div>
      <div>
        <span className="mb-0.5 block text-xs text-neutral-500">{t("formula.columns")}</span>
        <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
          {columns.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => insert(`prop("${p.name}")`)}
              className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      {help && (
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded border border-neutral-200 p-2 text-xs dark:border-neutral-700">
          <li className="text-neutral-500">{t("formula.operators")}</li>
          {Object.entries(FUNCTIONS).map(([name, f]) => (
            <li key={name}>
              <button type="button" onClick={() => insert(`${name}(`)} className="text-left font-mono hover:underline">
                {f.help}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("formula.numberFormat")}</span>
        <select
          aria-label={t("formula.numberFormat")}
          className={field}
          value={prop.config.formulaFormat ?? "number"}
          onChange={(e) => {
            const formulaFormat = e.target.value as "number" | "currency" | "percent";
            onChange({ ...prop.config, formulaFormat, ...(formulaFormat === "currency" && !prop.config.currency ? { currency: defaultCurrency, decimals: 2 } : {}) });
          }}
        >
          {FORMATS.map((f) => (
            <option key={f} value={f}>
              {typeLabel(f)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
