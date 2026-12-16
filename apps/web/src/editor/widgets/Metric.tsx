import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { Gauge, Plus, Settings2, SmilePlus, TrendingDown, TrendingUp, X } from "lucide-react";
import {
  calcLabel,
  cellNumber,
  currentPeriodKey,
  METRIC_OPERATORS,
  METRIC_PERIODS,
  metricCalc,
  metricFunctionsFor,
  metricRuleColor,
  metricSeries,
  metricTrend,
  numberFormat,
  OPTION_COLORS,
  t,
  type CalcFunction,
  type CalcResult,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type MessageKey,
  type MetricPeriod,
  type MetricPoint,
  type MetricRule,
  type OptionColor,
} from "@nootion/shared";
import { pageTitle } from "../../lib/tree";
import { pageIcon } from "../../lib/icons";
import { IconPanel, remember } from "../../components/IconPicker";
import { colorLabel, formatCalc, formatNumber, formatValue, numberFormatOf } from "../../database/format";
import { isPublic, tool } from "../HomeWidgets";
import { DatabaseFields, Field, OPTION_HEX, field, periodLabel, useSettings, useViewRows } from "./shared";

type Mode = "aggregate" | "row";
type Size = "s" | "m" | "l";

export interface MetricAttrs {
  mode: Mode;
  databaseId: string | null;
  viewId: string | null;
  rowId: string | null;
  /** Column computed (or read, for a row). null with "count_all": the number of rows. */
  property: string | null;
  fn: CalcFunction;
  label: string;
  icon: string | null;
  size: Size;
  color: OptionColor;
  rules: MetricRule[];
  /** Date column of the curve under the value; null: no curve. */
  dateProp: string | null;
  period: MetricPeriod;
  cumulative: boolean;
  /** A fall is good news (expenses, open tickets): the trend shows green when it goes down. */
  invertTrend: boolean;
}

const SIZES: Record<Size, { value: string; spark: number; pad: string }> = {
  s: { value: "text-xl", spark: 32, pad: "p-3" },
  m: { value: "text-3xl", spark: 44, pad: "p-4" },
  l: { value: "text-5xl", spark: 64, pad: "p-5" },
};
const DATE_TYPES = ["date", "created_time", "last_edited_time"];
const NUMERIC = ["number", "currency", "percent"];

/** What a tile shows: the text, and the number behind it when there is one (for the rules and the animation). */
interface Shown {
  text: string;
  number: number | null;
  format: ((n: number) => string) | null;
}

function shownCalc(result: CalcResult | null, prop: DatabaseProperty | null, data: DatabaseData): Shown {
  if (!result) return { text: "–", number: null, format: null };
  const fmtProp = prop?.type === "rollup" ? (data.rollupTargets[prop.id] ?? null) : prop;
  const format = (n: number) => formatCalc({ ...result, value: n } as CalcResult, fmtProp);
  if (result.kind === "date") return { text: formatCalc(result, fmtProp), number: null, format: null };
  return { text: format(result.value), number: result.value, format };
}

function shownCell(prop: DatabaseProperty, row: DatabaseRow, data: DatabaseData): Shown {
  const value: CellValue = prop.type === "title" ? row.title : (row.values[prop.id] ?? null);
  if (prop.type === "rollup" && value && typeof value === "object" && "kind" in value && value.kind !== "list")
    return shownCalc(value as CalcResult, prop, data);
  if (prop.type === "formula" && value && typeof value === "object" && "kind" in value) {
    const r = value as { kind: string; value: unknown };
    if (r.kind === "number" && typeof r.value === "number") {
      const fmt = numberFormatOf(prop);
      const format = (n: number) => (NUMERIC.includes(fmt.type) ? formatNumber(n, fmt) : numberFormat({ maximumFractionDigits: 2 }).format(n));
      return { text: format(r.value), number: r.value, format };
    }
    if (r.kind === "boolean") return { text: r.value ? "✓" : "✗", number: r.value ? 1 : 0, format: null };
    return { text: Array.isArray(r.value) ? r.value.join(", ") : String(r.value ?? ""), number: null, format: null };
  }
  if (prop.type === "rollup" && value && typeof value === "object" && "kind" in value) {
    const list = (value as { values: CellValue[] }).values;
    const target = data.rollupTargets[prop.id];
    return { text: target ? list.map((v) => formatValue(target, v, data.people)).join(", ") : String(list.length), number: null, format: null };
  }
  const n = cellNumber(prop, value);
  if (NUMERIC.includes(prop.type) && n !== null) {
    const format = (x: number) => formatNumber(x, prop);
    return { text: format(n), number: n, format };
  }
  if (prop.type === "checkbox") return { text: value === true ? "✓" : "✗", number: value === true ? 1 : 0, format: null };
  return { text: formatValue(prop, value, data.people) || "–", number: null, format: null };
}

/** The shown number glides to its new value when the data changes, so that a live update can be seen. */
function useGlide(target: number | null): number | null {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (target === null || from.current === null || from.current === target || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setValue(target);
      return;
    }
    const start = from.current;
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const k = Math.min((now - began) / 600, 1);
      const eased = 1 - (1 - k) ** 3;
      const v = k === 1 ? target : start + (target - start) * eased;
      from.current = v;
      setValue(v);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

export function Sparkline({ points, color, height, label }: { points: MetricPoint[]; color: string; height: number; label: (p: MetricPoint) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useMemo(() => `spark-${Math.random().toString(36).slice(2)}`, []);
  if (points.length < 2) return null;
  const W = 160;
  const H = height;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => 3 + (H - 6) * (1 - (v - lo) / span);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const shown = hover !== null ? points[hover] : null;
  return (
    <div className="relative w-full min-w-0 @[17rem]:ml-auto @[17rem]:max-w-[220px] @[17rem]:flex-1" data-metric-spark={points.length}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block w-full overflow-visible"
        style={{ height: H }}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)));
        }}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={points.map(label).join(", ")}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.28} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <polygon points={`0,${H} ${line} ${W},${H}`} fill={`url(#${id})`} />
        <polyline points={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {hover !== null && shown && (
          <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke={color} strokeOpacity={0.4} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {shown && (
        <span className="pointer-events-none absolute -top-6 right-0 whitespace-nowrap rounded bg-neutral-900 px-1.5 py-0.5 text-[11px] text-white shadow dark:bg-neutral-100 dark:text-neutral-900">
          {label(shown)}
        </span>
      )}
    </div>
  );
}

export function MetricView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const a = node.attrs as MetricAttrs;
  const editable = editor.isEditable && !isPublic(extension);
  const settings = useSettings();
  const [iconAnchor, setIconAnchor] = useState<HTMLElement | null>(null);
  const { db, data, rows } = useViewRows(isPublic(extension) ? null : a.databaseId, a.viewId);
  const prop = data?.properties.find((p) => p.id === a.property) ?? null;
  const row = a.mode === "row" ? data?.rows.find((r) => r.id === a.rowId) : undefined;

  const shown: Shown | null = useMemo(() => {
    if (!data) return null;
    if (a.mode === "row") return row && prop ? shownCell(prop, row, data) : null;
    return shownCalc(metricCalc(data, rows, prop?.id ?? null, prop ? a.fn : "count_all"), prop, data);
  }, [data, rows, row, prop, a.mode, a.fn]);

  const points = useMemo(
    () =>
      data && a.mode === "aggregate" && a.dateProp
        ? metricSeries(data, rows, prop?.id ?? null, prop ? a.fn : "count_all", a.dateProp, a.period, { cumulative: a.cumulative, limit: 12 })
        : [],
    [data, rows, prop, a.mode, a.fn, a.dateProp, a.period, a.cumulative],
  );
  const trend = metricTrend(points, currentPeriodKey(a.period));
  const glide = useGlide(shown?.number ?? null);
  if (isPublic(extension)) return <NodeViewWrapper />;

  const ruleColor = shown ? metricRuleColor(a.rules, shown.number, shown.text) : null;
  const accent = OPTION_HEX[a.color] ?? OPTION_HEX.blue!;
  const size = SIZES[a.size] ?? SIZES.m;
  const text = shown ? (glide !== null && shown.format ? shown.format(glide) : shown.text) : "";
  const defaultLabel = !data
    ? t("widget.metric")
    : a.mode === "row"
      ? row && prop
        ? `${pageTitle(row.title)} · ${prop.name}`
        : t("widget.metric")
      : prop
        ? `${calcLabel(a.fn)} · ${prop.name}`
        : t("widget.metricRows");
  const label = a.label || defaultLabel;
  const href = a.mode === "row" && a.rowId ? `/page/${a.rowId}` : a.databaseId ? `/page/${a.databaseId}` : null;
  const good = trend === null ? null : a.invertTrend ? trend.value <= 0 : trend.value >= 0;
  const fmtPoint = (p: MetricPoint) => `${periodLabel(p.key, a.period)} : ${shown?.format ? shown.format(p.value) : numberFormat().format(p.value)}`;

  let body: ReactNode;
  if (!a.databaseId)
    body = (
      <div className="flex flex-col items-start gap-2 text-sm text-neutral-500">
        <span>{editable ? t("widget.metricChoose") : t("calendarBlock.emptyReadOnly")}</span>
        {editable && (
          <button className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700" onClick={(e) => settings.open(e.currentTarget)}>
            {t("widget.chooseDatabase")}
          </button>
        )}
      </div>
    );
  else if (db.isError) body = <p className="text-sm text-neutral-500">🔒 {t("database.private")}</p>;
  else if (data && a.mode === "row" && (!row || !prop))
    body = (
      <button className="text-left text-sm text-neutral-500 hover:underline" disabled={!editable} onClick={(e) => settings.open(e.currentTarget)}>
        {t("widget.metricChooseRow")}
      </button>
    );
  else
    body = (
      // Side by side when the tile is wide enough, the curve under the value in a narrow column.
      <div className="flex flex-col gap-2 @[17rem]:flex-row @[17rem]:items-end @[17rem]:gap-3">
        <div className="min-w-0 @[17rem]:shrink-0">
          <div
            className={`${size.value} truncate font-semibold leading-tight tracking-tight tabular-nums`}
            style={ruleColor ? { color: OPTION_HEX[ruleColor] } : undefined}
            data-metric-value={shown?.number ?? shown?.text ?? ""}
            data-metric-color={ruleColor ?? undefined}
            title={shown?.text}
          >
            {data ? text : <span className="inline-block h-[1em] w-24 animate-pulse rounded bg-neutral-100 align-middle dark:bg-neutral-800" />}
          </div>
          {trend !== null && (
            <div
              className={`mt-1 flex items-center gap-1 text-xs font-medium tabular-nums ${good ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
              data-metric-trend={Math.round(trend.value * 10) / 10}
              title={t("widget.metricTrendHelp", { period: periodLabel(trend.from.key, a.period) })}
            >
              {trend.value >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {numberFormat({ style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(trend.value / 100)}
            </div>
          )}
        </div>
        <Sparkline points={points} color={ruleColor ? OPTION_HEX[ruleColor]! : accent} height={size.spark} label={fmtPoint} />
      </div>
    );

  return (
    <NodeViewWrapper className="metric-block my-2" contentEditable={false} data-drag-handle="" data-widget="metric" data-size={a.size}>
      <div
        className={`group/metric @container relative rounded-xl border border-neutral-200 bg-white ${size.pad} shadow-sm transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900`}
      >
        <div className="mb-1.5 flex min-w-0 items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-base leading-none"
            style={{ background: `${accent}1f`, color: accent }}
            aria-hidden
          >
            {pageIcon(a.icon) ?? <Gauge size={15} />}
          </span>
          {href ? (
            <Link to={href} className="min-w-0 truncate font-medium text-inherit hover:underline" title={label}>
              {label}
            </Link>
          ) : (
            <span className="min-w-0 truncate font-medium">{label}</span>
          )}
          {editable && (
            <span
              className="absolute right-2 top-2 rounded bg-white opacity-0 transition-opacity dark:bg-neutral-900 group-hover/metric:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
              data-print-hide
            >
              <button className={tool} onClick={(e) => settings.open(e.currentTarget)} aria-label={t("widget.settings")} title={t("widget.settings")}>
                <Settings2 size={14} />
              </button>
            </span>
          )}
        </div>
        {body}
      </div>
      {settings.panel(<MetricSettings a={a} data={data} update={updateAttributes} onIcon={setIconAnchor} />, 300)}
      {iconAnchor && (
        <IconPanel
          anchor={iconAnchor}
          hasIcon={!!a.icon}
          onClose={() => setIconAnchor(null)}
          onPick={(i) => {
            if (i) remember(i);
            updateAttributes({ icon: i });
            setIconAnchor(null);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

const choice = (on: boolean) =>
  `rounded border px-1 py-1 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"}`;

function MetricSettings({
  a,
  data,
  update,
  onIcon,
}: {
  a: MetricAttrs;
  data: DatabaseData | undefined;
  update: (attrs: Partial<MetricAttrs>) => void;
  onIcon: (el: HTMLElement) => void;
}) {
  const [query, setQuery] = useState("");
  const props = (data?.properties ?? []).filter((p) => p.type !== "button");
  const prop = props.find((p) => p.id === a.property) ?? null;
  const fns = data ? metricFunctionsFor(data, prop) : [];
  const dates = props.filter((p) => DATE_TYPES.includes(p.type));
  const found = (data?.rows ?? []).filter((r) => !query || pageTitle(r.title).toLowerCase().includes(query.toLowerCase())).slice(0, 200);

  return (
    <>
      <div className="grid grid-cols-2 gap-1">
        {(["aggregate", "row"] as Mode[]).map((m) => (
          <button key={m} className={choice(a.mode === m)} onClick={() => update({ mode: m, property: null, fn: m === "row" ? a.fn : "count_all" })}>
            {t(`widget.metric_${m}` as MessageKey)}
          </button>
        ))}
      </div>
      <DatabaseFields
        databaseId={a.databaseId}
        viewId={a.viewId}
        onChange={(x) => update(x.databaseId ? { ...x, rowId: null, property: null, fn: "count_all", dateProp: null } : x)}
      />
      {data && a.mode === "row" && (
        <Field label={t("widget.metricRow")}>
          <input className={`${field} mb-1`} value={query} placeholder={t("widget.metricSearchRow")} onChange={(e) => setQuery(e.target.value)} />
          <select className={field} size={Math.min(6, Math.max(2, found.length))} value={a.rowId ?? ""} onChange={(e) => update({ rowId: e.target.value })}>
            {found.map((r) => (
              <option key={r.id} value={r.id}>
                {pageTitle(r.title)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {data && (
        <Field label={t(a.mode === "row" ? "widget.metricProperty" : "widget.metricColumn")}>
          <select
            className={field}
            value={a.property ?? ""}
            onChange={(e) => {
              const next = props.find((p) => p.id === e.target.value) ?? null;
              const allowed = data ? metricFunctionsFor(data, next) : [];
              update({
                property: next?.id ?? null,
                fn: allowed.includes("sum") ? "sum" : allowed.includes("count_not_empty") ? "count_not_empty" : "count_all",
              });
            }}
          >
            {a.mode === "aggregate" ? (
              <option value="">{t("widget.metricRows")}</option>
            ) : (
              <option value="" disabled>
                {t("widget.metricChooseProperty")}
              </option>
            )}
            {props.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {data && a.mode === "aggregate" && prop && (
        <Field label={t("widget.metricCalc")}>
          <select className={field} value={fns.includes(a.fn) ? a.fn : ""} onChange={(e) => update({ fn: e.target.value as CalcFunction })}>
            {!fns.includes(a.fn) && <option value="" disabled />}
            {fns.map((fn) => (
              <option key={fn} value={fn}>
                {calcLabel(fn)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {data && a.mode === "aggregate" && <p className="text-xs text-neutral-400">{t("widget.viewHelp")}</p>}

      <div className="flex items-end gap-2">
        <button
          className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded border border-neutral-300 text-base hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          onClick={(e) => onIcon(e.currentTarget)}
          aria-label={t("icon.change")}
          title={t("icon.change")}
        >
          {pageIcon(a.icon) ?? <SmilePlus size={15} className="text-neutral-400" />}
        </button>
        <Field label={t("widget.label")}>
          <input className={field} value={a.label} placeholder={t("widget.metricLabelPlaceholder")} onChange={(e) => update({ label: e.target.value })} />
        </Field>
      </div>
      <Field label={t("widget.metricSize")}>
        <div className="grid grid-cols-3 gap-1">
          {(["s", "m", "l"] as Size[]).map((s) => (
            <button key={s} className={choice(a.size === s)} onClick={() => update({ size: s })}>
              {t(`widget.metricSize_${s}` as MessageKey)}
            </button>
          ))}
        </div>
      </Field>
      <Field label={t("widget.color")}>
        <ColorDots value={a.color} onChange={(color) => update({ color })} />
      </Field>

      {data && a.mode === "aggregate" && (
        <>
          <Field label={t("widget.metricCurve")}>
            <select className={field} value={a.dateProp ?? ""} onChange={(e) => update({ dateProp: e.target.value || null })}>
              <option value="">{t("widget.metricNoCurve")}</option>
              {dates.map((p) => (
                <option key={p.id} value={p.id}>
                  {t("widget.metricBy", { name: p.name })}
                </option>
              ))}
            </select>
          </Field>
          {a.dateProp && (
            <>
              <Field label={t("widget.metricPeriod")}>
                <select className={field} value={a.period} onChange={(e) => update({ period: e.target.value as MetricPeriod })}>
                  {METRIC_PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {t(`widget.period_${p}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" className="mt-0.5 accent-blue-600" checked={a.cumulative} onChange={(e) => update({ cumulative: e.target.checked })} />
                <span>{t("widget.metricCumulative")}</span>
              </label>
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" className="mt-0.5 accent-blue-600" checked={a.invertTrend} onChange={(e) => update({ invertTrend: e.target.checked })} />
                <span>{t("widget.metricInvert")}</span>
              </label>
            </>
          )}
        </>
      )}

      <RulesEditor rules={a.rules ?? []} onChange={(rules) => update({ rules })} />
    </>
  );
}

function ColorDots({ value, onChange }: { value: OptionColor | null; onChange: (c: OptionColor) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {OPTION_COLORS.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          aria-label={colorLabel(c)}
          title={colorLabel(c)}
          className={`h-5 w-5 rounded-full ring-offset-1 dark:ring-offset-neutral-900 ${value === c ? "ring-2 ring-blue-500" : ""}`}
          style={{ background: OPTION_HEX[c] }}
        />
      ))}
    </div>
  );
}

function RulesEditor({ rules, onChange }: { rules: MetricRule[]; onChange: (rules: MetricRule[]) => void }) {
  const set = (i: number, patch: Partial<MetricRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div>
      <span className="mb-0.5 block text-xs text-neutral-500">{t("widget.metricRules")}</span>
      <div className="space-y-1">
        {rules.map((r, i) => (
          <div key={i} className="flex items-center gap-1" data-metric-rule={i}>
            <select
              className={`${field} w-14 shrink-0 px-1`}
              value={r.op}
              aria-label={t("widget.metricRuleOperator")}
              onChange={(e) => set(i, { op: e.target.value as MetricRule["op"] })}
            >
              {METRIC_OPERATORS.map((op) => (
                <option key={op} value={op}>
                  {t(`widget.metricOp_${op}` as MessageKey)}
                </option>
              ))}
            </select>
            <input
              className={`${field} min-w-0`}
              value={r.value}
              aria-label={t("widget.metricRuleValue")}
              onChange={(e) => set(i, { value: e.target.value })}
            />
            <select
              className={`${field} w-20 shrink-0 px-1`}
              value={r.color}
              aria-label={t("widget.color")}
              style={{ color: OPTION_HEX[r.color] }}
              onChange={(e) => set(i, { color: e.target.value as OptionColor })}
            >
              {OPTION_COLORS.map((c) => (
                <option key={c} value={c} style={{ color: OPTION_HEX[c] }}>
                  {colorLabel(c)}
                </option>
              ))}
            </select>
            <button className={tool} onClick={() => onChange(rules.filter((_, j) => j !== i))} aria-label={t("common.remove")} title={t("common.remove")}>
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      <button
        className={`${tool} mt-1`}
        onClick={() => onChange([...rules, { op: rules.length ? "lt" : "gte", value: "", color: rules.length ? "red" : "green" }])}
      >
        <Plus size={13} /> {t("widget.metricAddRule")}
      </button>
      {!rules.length && <p className="mt-1 text-xs text-neutral-400">{t("widget.metricRulesHelp")}</p>}
    </div>
  );
}
