import { calcFunctionsFor, computeCalc, formulaCalcInput, rollupCalcInput, type CalcFunction, type CalcResult } from "./calculations.js";
import type { CellValue, DatabaseProperty, DatabaseRow, DateValue, OptionColor, PropertyType, RollupValue } from "./databases.js";
import type { FormulaResult } from "./formula.js";

/**
 * The value block (a KPI tile): one number or value taken from a database, either a cell of one row or a
 * calculation over the rows of a view, with an optional curve of how it moved over time and colors set by thresholds.
 * Computed in the browser, from the same data and calculations as a table's footer.
 */

/** What the value block needs from a database. */
export interface MetricSource {
  properties: DatabaseProperty[];
  rollupTargets: Record<string, DatabaseProperty | null>;
}

/** Steps of the curve under a value: rows are grouped by the period of a date column. */
export const METRIC_PERIODS = ["day", "week", "month", "quarter", "year"] as const;
export type MetricPeriod = (typeof METRIC_PERIODS)[number];

/** Comparisons of a color rule. Numbers compare as numbers, anything else as text (case ignored). */
export const METRIC_OPERATORS = ["gt", "gte", "lt", "lte", "eq", "ne"] as const;
export type MetricOperator = (typeof METRIC_OPERATORS)[number];

export interface MetricRule {
  op: MetricOperator;
  value: string;
  color: OptionColor;
}

/** Plain values of a column over some rows, and the type that decides their calculations (rollups and formulas included). */
export function metricColumn(src: MetricSource, prop: DatabaseProperty, rows: DatabaseRow[]): { values: CellValue[]; type: PropertyType } {
  const values = rows.map((r) => (prop.type === "title" ? r.title : (r.values[prop.id] ?? null)));
  if (prop.type === "rollup") return rollupCalcInput(values, src.rollupTargets[prop.id] ?? null);
  if (prop.type === "formula") return formulaCalcInput(values);
  return { values, type: prop.type };
}

/** Calculations offered for a column (with no column: only counting rows). */
export function metricFunctionsFor(src: MetricSource, prop: DatabaseProperty | null | undefined): CalcFunction[] {
  if (!prop) return ["count_all"];
  return calcFunctionsFor(metricColumnType(src, prop));
}

/** Type that decides which calculations a column offers, without rows to look at. */
function metricColumnType(src: MetricSource, prop: DatabaseProperty): PropertyType {
  if (prop.type === "rollup") {
    const fn = prop.config.rollupFunction;
    // A rollup that shows the original values keeps their type; one that computes gives a number (or a date).
    if (!fn || fn === "show_original") return src.rollupTargets[prop.id]?.type ?? "text";
    return fn === "earliest" || fn === "latest" ? "date" : "number";
  }
  return prop.type;
}

/** A calculation over rows: the column's values through the same code as a table's footer. Without a column: the number of rows. */
export function metricCalc(src: MetricSource, rows: DatabaseRow[], propId: string | null, fn: CalcFunction): CalcResult | null {
  const prop = propId ? src.properties.find((p) => p.id === propId) : undefined;
  if (!prop || fn === "count_all") return { kind: "count", value: rows.length };
  const { values, type } = metricColumn(src, prop, rows);
  return calcFunctionsFor(type).includes(fn) ? computeCalc(fn, values, type) : null;
}

/** The number in a cell, when it holds one (a number, a formula or a rollup that computes one, a checkbox as 1 or 0). */
export function cellNumber(prop: DatabaseProperty, value: CellValue): number | null {
  if (value === null || value === undefined) return prop.type === "checkbox" ? 0 : null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "object" && !Array.isArray(value) && "kind" in value) {
    const v = value as FormulaResult | RollupValue;
    if (v.kind === "number" || v.kind === "count" || v.kind === "percent" || v.kind === "days") return v.value;
    if (v.kind === "boolean") return v.value ? 1 : 0;
  }
  return null;
}

/** The period a date falls in, as a key that sorts in time: "2026-03-14" (a day, or the Monday of a week), "2026-03", "2026-Q1", "2026". */
export function periodKey(iso: string, period: MetricPeriod): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!day) return null;
  // A date with a time is taken in the reader's time zone, like everywhere else.
  const d = iso.length > 10 ? new Date(iso) : new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = d.getMonth();
  const pad = (n: number) => String(n).padStart(2, "0");
  switch (period) {
    case "day":
      return `${y}-${pad(m + 1)}-${pad(d.getDate())}`;
    case "week": {
      const monday = new Date(y, m, d.getDate() - ((d.getDay() + 6) % 7));
      return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
    }
    case "month":
      return `${y}-${pad(m + 1)}`;
    case "quarter":
      return `${y}-Q${Math.floor(m / 3) + 1}`;
    case "year":
      return `${y}`;
  }
}

/** Key of the period today falls in, in the reader's time zone. */
export function currentPeriodKey(period: MetricPeriod, now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return periodKey(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, period)!;
}

/** The period after `key`. */
export function nextPeriod(key: string, period: MetricPeriod): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  switch (period) {
    case "day":
    case "week": {
      const [y, m, d] = key.split("-").map(Number) as [number, number, number];
      const next = new Date(y, m - 1, d + (period === "day" ? 1 : 7));
      return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
    }
    case "month": {
      const [y, m] = key.split("-").map(Number) as [number, number];
      return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
    }
    case "quarter": {
      const [y, q] = key.split("-Q").map(Number) as [number, number];
      return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`;
    }
    case "year":
      return String(Number(key) + 1);
  }
}

function dateOfRow(row: DatabaseRow, prop: DatabaseProperty): string | null {
  const v = row.values[prop.id];
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "start" in v) return (v as DateValue).start;
  if (v && typeof v === "object" && "kind" in v && (v as FormulaResult).kind === "date") return (v as { value: string }).value;
  return null;
}

export interface MetricPoint {
  key: string;
  value: number;
}

/**
 * How the value moved: the rows grouped by period of a date column, the calculation made for each period (or, when
 * `cumulative`, over every row up to the end of it: a balance rather than a monthly total). Periods without rows are
 * filled in, so that the curve keeps its time scale; only the last `limit` are kept. Rows without a date are left out.
 */
export function metricSeries(
  src: MetricSource,
  rows: DatabaseRow[],
  propId: string | null,
  fn: CalcFunction,
  dateId: string,
  period: MetricPeriod,
  opts: { cumulative?: boolean; limit?: number; now?: Date } = {},
): MetricPoint[] {
  const dateProp = src.properties.find((p) => p.id === dateId);
  if (!dateProp) return [];
  const byKey = new Map<string, DatabaseRow[]>();
  for (const row of rows) {
    const iso = dateOfRow(row, dateProp);
    const key = iso && periodKey(iso, period);
    if (!key) continue;
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }
  if (!byKey.size) return [];
  const keys = [...byKey.keys()].sort();
  const first = keys[0]!;
  let last = keys[keys.length - 1]!;
  const limit = Math.max(2, opts.limit ?? 12);
  // Up to today, so that a quiet month shows as such instead of the curve stopping at the last row (not when the
  // rows are all older than the curve is long: it would be flat).
  const today = currentPeriodKey(period, opts.now);
  if (today > last) {
    let k = last;
    for (let i = 0; i < limit && k < today; i++) k = nextPeriod(k, period);
    if (k === today) last = today;
  }
  const all: string[] = [];
  for (let k = first; k <= last && all.length < 5000; k = nextPeriod(k, period)) all.push(k);
  const shown = all.slice(-limit);
  const num = (r: CalcResult | null) => (r && r.kind !== "date" ? r.value : null);
  if (!opts.cumulative) {
    return shown
      .map((key) => {
        const bucket = byKey.get(key);
        // A period without rows counts as nothing for a count or a sum, and is skipped for an average or a minimum.
        const value = bucket
          ? num(metricCalc(src, bucket, propId, fn))
          : ["count_all", "sum", "count_values", "count_not_empty", "checked"].includes(fn)
            ? 0
            : null;
        return { key, value: value ?? NaN };
      })
      .filter((p) => !Number.isNaN(p.value));
  }
  const before: DatabaseRow[] = [];
  for (const key of all) {
    if (key >= shown[0]!) break;
    before.push(...(byKey.get(key) ?? []));
  }
  const points: MetricPoint[] = [];
  const upTo = [...before];
  for (const key of shown) {
    upTo.push(...(byKey.get(key) ?? []));
    const value = num(metricCalc(src, upTo, propId, fn));
    if (value !== null) points.push({ key, value });
  }
  return points;
}

/**
 * Change from the previous point to the last one, in percent of the previous one (null when it can't be said). With
 * `current` (the key of today's period) and a curve that goes on into the future (deadlines…), the point of today's
 * period is taken as the last one.
 */
export function metricTrend(points: MetricPoint[], current?: string | null): { value: number; from: MetricPoint } | null {
  const at = current ? points.findIndex((p) => p.key === current) : -1;
  const i = at > 0 ? at : points.length - 1;
  if (i < 1) return null;
  const prev = points[i - 1]!.value;
  const last = points[i]!.value;
  const from = points[i - 1]!;
  if (prev === 0) return last === 0 ? { value: 0, from } : null;
  return { value: ((last - prev) / Math.abs(prev)) * 100, from };
}

/** Color given by the first rule the value meets. `text` is how the value reads, for rules that compare text. */
export function metricRuleColor(rules: MetricRule[] | undefined, value: number | null, text: string): OptionColor | null {
  for (const rule of rules ?? []) {
    const raw = rule.value.trim();
    if (raw === "") continue;
    const target = Number(raw.replace(/\s/g, "").replace(",", "."));
    if (value !== null && Number.isFinite(target)) {
      const ok =
        rule.op === "gt"
          ? value > target
          : rule.op === "gte"
            ? value >= target
            : rule.op === "lt"
              ? value < target
              : rule.op === "lte"
                ? value <= target
                : rule.op === "eq"
                  ? value === target
                  : value !== target;
      if (ok) return rule.color;
      continue;
    }
    const same = text.trim().toLowerCase() === raw.toLowerCase();
    if ((rule.op === "eq" && same) || (rule.op === "ne" && !same)) return rule.color;
  }
  return null;
}
