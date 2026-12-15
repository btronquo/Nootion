import { describe, expect, it } from "vitest";
import {
  cellNumber,
  metricCalc,
  metricFunctionsFor,
  metricRuleColor,
  metricSeries,
  metricTrend,
  periodKey,
  nextPeriod,
  type DatabaseProperty,
  type DatabaseRow,
  type MetricSource,
} from "@nootion/shared";

const prop = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({
  id,
  name: id,
  type,
  config,
  position: 0,
});
const amount = prop("amount", "currency", { currency: "EUR" });
const day = prop("day", "date");
const paid = prop("paid", "checkbox");
const total = prop("total", "formula", { expression: "" });
const src: MetricSource = { properties: [prop("title", "title"), amount, day, paid, total], rollupTargets: {} };

let n = 0;
const row = (values: DatabaseRow["values"]): DatabaseRow =>
  ({
    id: `r${++n}`,
    title: `Row ${n}`,
    icon: null,
    cover: null,
    coverPosition: 50,
    values,
    createdAt: "",
    updatedAt: "",
    createdBy: null,
  }) as unknown as DatabaseRow;

const rows = [
  row({ amount: 100, day: { start: "2026-01-05" }, paid: true }),
  row({ amount: -40, day: { start: "2026-01-20" }, paid: false }),
  row({ amount: 250, day: { start: "2026-03-02" }, paid: true }),
  row({ amount: 10, day: null }),
];

describe("value block", () => {
  it("computes over rows like a table's footer", () => {
    expect(metricCalc(src, rows, null, "count_all")).toEqual({ kind: "count", value: 4 });
    expect(metricCalc(src, rows, "amount", "sum")).toEqual({ kind: "number", value: 320 });
    expect(metricCalc(src, rows, "amount", "average")).toEqual({ kind: "number", value: 80 });
    expect(metricCalc(src, rows, "paid", "percent_checked")).toEqual({ kind: "percent", value: 50 });
    // A calculation a column doesn't offer gives nothing rather than a wrong number.
    expect(metricCalc(src, rows, "paid", "sum")).toBeNull();
  });

  it("offers the calculations of the column's type", () => {
    expect(metricFunctionsFor(src, null)).toEqual(["count_all"]);
    expect(metricFunctionsFor(src, amount)).toContain("sum");
    expect(metricFunctionsFor(src, paid)).toContain("percent_checked");
    expect(metricFunctionsFor(src, total)).toContain("average");
  });

  it("reads the number of one cell", () => {
    expect(cellNumber(amount, 12.5)).toBe(12.5);
    expect(cellNumber(total, { kind: "number", value: 7 })).toBe(7);
    expect(cellNumber(paid, null)).toBe(0);
    expect(cellNumber(day, { start: "2026-01-01" })).toBeNull();
  });

  it("keys periods so that they sort in time", () => {
    expect(periodKey("2026-03-14", "day")).toBe("2026-03-14");
    expect(periodKey("2026-03-14", "week")).toBe("2026-03-09");
    expect(periodKey("2026-03-14", "month")).toBe("2026-03");
    expect(periodKey("2026-03-14", "quarter")).toBe("2026-Q1");
    expect(periodKey("2026-03-14", "year")).toBe("2026");
    expect(periodKey("nope", "day")).toBeNull();
    expect(nextPeriod("2026-12", "month")).toBe("2027-01");
    expect(nextPeriod("2026-Q4", "quarter")).toBe("2027-Q1");
    expect(nextPeriod("2026-12-28", "week")).toBe("2027-01-04");
    expect(nextPeriod("2026-02-28", "day")).toBe("2026-03-01");
  });

  it("draws a curve per period, empty periods included", () => {
    const now = new Date(2026, 2, 20);
    expect(metricSeries(src, rows, "amount", "sum", "day", "month", { now })).toEqual([
      { key: "2026-01", value: 60 },
      { key: "2026-02", value: 0 },
      { key: "2026-03", value: 250 },
    ]);
    // A balance: everything up to the end of each month.
    expect(metricSeries(src, rows, "amount", "sum", "day", "month", { now, cumulative: true }).map((p) => p.value)).toEqual([60, 60, 310]);
    // An average skips the months without rows.
    expect(metricSeries(src, rows, "amount", "average", "day", "month", { now }).map((p) => p.key)).toEqual(["2026-01", "2026-03"]);
    // Goes on to today, and keeps only the last points.
    const later = metricSeries(src, rows, null, "count_all", "day", "month", { now: new Date(2026, 5, 1), limit: 4 });
    expect(later.map((p) => p.key)).toEqual(["2026-03", "2026-04", "2026-05", "2026-06"]);
    // The cumulative curve still counts what came before its first point.
    expect(metricSeries(src, rows, "amount", "sum", "day", "month", { now: new Date(2026, 5, 1), limit: 4, cumulative: true })[0]).toEqual({
      key: "2026-03",
      value: 310,
    });
    expect(metricSeries(src, rows, "amount", "sum", "missing", "month")).toEqual([]);
  });

  it("gives the change since the previous period", () => {
    const pts = (...v: number[]) => v.map((value, i) => ({ key: `k${i}`, value }));
    expect(metricTrend(pts(100, 102.3))!.value).toBeCloseTo(2.3);
    expect(metricTrend(pts(-50, -25))).toEqual({ value: 50, from: { key: "k0", value: -50 } });
    expect(metricTrend(pts(0, 5))).toBeNull();
    expect(metricTrend(pts(5))).toBeNull();
    // A curve that runs into the future: today's period against the one before.
    expect(metricTrend(pts(10, 20, 80, 80), "k1")!.value).toBe(100);
  });

  it("colors by the first rule met", () => {
    const rules = [
      { op: "lt" as const, value: "0", color: "red" as const },
      { op: "gte" as const, value: "1 000", color: "green" as const },
      { op: "eq" as const, value: "Done", color: "blue" as const },
    ];
    expect(metricRuleColor(rules, -1, "-1")).toBe("red");
    expect(metricRuleColor(rules, 1500, "1 500")).toBe("green");
    expect(metricRuleColor(rules, 500, "500")).toBeNull();
    expect(metricRuleColor(rules, null, "done")).toBe("blue");
    expect(metricRuleColor([{ op: "gt", value: "", color: "red" }], 5, "5")).toBeNull();
  });
});
