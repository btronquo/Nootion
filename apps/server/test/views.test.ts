import { describe, expect, it } from "vitest";
import {
  applyView,
  searchRows,
  calendarDateProp,
  daysBetween,
  formatRelativePeriod,
  parseRelativePeriod,
  relativePeriodBounds,
  groupRows,
  initialValues,
  moveToGroup,
  rowDays,
  shiftDate,
  type DatabaseProperty,
  type DatabaseRow,
  type ViewContext,
} from "@nootion/shared";
import { setLocaleResolver } from "@nootion/shared";

// These tests check French messages and formats.
setLocaleResolver(() => "fr");

const prop = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({
  id,
  name: id,
  type,
  config,
  position: 0,
});
const title = prop("title", "title");
const amount = prop("amount", "currency");
const due = prop("due", "date");
const paid = prop("paid", "checkbox");
const status = prop("status", "select", {
  options: [
    { id: "s1", name: "À payer", color: "red" },
    { id: "s2", name: "Payée", color: "green" },
  ],
});
const owner = prop("owner", "person");
const total = prop("total", "formula", { expression: "" });

let n = 0;
const row = (t: string, values: DatabaseRow["values"]): DatabaseRow => ({
  id: `r${++n}`,
  title: t,
  icon: null,
  cover: null,
  coverPosition: 50,
  values,
  createdAt: "",
  updatedAt: "",
  createdBy: null,
});

const rows = [
  row("EDF", { amount: 120, due: { start: "2026-10-01" }, paid: true, status: "s2", owner: ["u1"], total: { kind: "number", value: 144 } }),
  row("Free", { amount: 29.99, due: { start: "2026-11-05" }, paid: false, status: "s1", owner: ["u2"], total: { kind: "number", value: 35.99 } }),
  row("Éco", { amount: null, due: null, paid: null, status: null, owner: [], total: null }),
  row("Assurance", {
    amount: 60,
    due: { start: "2026-10-30" },
    paid: false,
    status: "s1",
    owner: ["u1", "u2"],
    total: { kind: "number", value: 72 },
  }),
];
const ctx: ViewContext = {
  properties: [title, amount, due, paid, status, owner, total],
  rows,
  people: { u1: "Boris", u2: "Alice" },
  related: {},
  rollupTargets: {},
  me: "u1",
};
const titles = (r: DatabaseRow[]) => r.map((x) => x.title);
const now = new Date(2026, 9, 29, 12);

describe("filters, sorts and groups", () => {
  it("filters by text, number, date, checkbox, select, person and formula", () => {
    expect(titles(applyView(ctx, { filters: [{ propertyId: "title", operator: "contains", value: "eco" }] }))).toEqual(["Éco"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "amount", operator: "gt", value: 50 }] }))).toEqual(["EDF", "Assurance"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "amount", operator: "is_empty" }] }))).toEqual(["Éco"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "due", operator: "within", value: "next_week" }] }, now))).toEqual(["Free", "Assurance"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "due", operator: "before", value: "today" }] }, now))).toEqual(["EDF"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "paid", operator: "unchecked" }] }))).toEqual(["Free", "Éco", "Assurance"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "status", operator: "is", value: "s1" }] }))).toEqual(["Free", "Assurance"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "owner", operator: "contains", value: "me" }] }))).toEqual(["EDF", "Assurance"]);
    expect(titles(applyView(ctx, { filters: [{ propertyId: "total", operator: "gte", value: 72 }] }))).toEqual(["EDF", "Assurance"]);
  });

  it("combines filters with and / or, and ignores incomplete filters", () => {
    const filters = [
      { propertyId: "status", operator: "is" as const, value: "s1" },
      { propertyId: "amount", operator: "lt" as const, value: 50 },
    ];
    expect(titles(applyView(ctx, { filters }))).toEqual(["Free"]);
    expect(titles(applyView(ctx, { filters, filterMode: "or" }))).toEqual(["Free", "Assurance"]);
    expect(applyView(ctx, { filters: [{ propertyId: "title", operator: "contains", value: "" }] })).toHaveLength(4);
    expect(applyView(ctx, { filters: [{ propertyId: "gone", operator: "is_empty" }] })).toHaveLength(4);
    // An operator that doesn't fit the column (after a type change) is ignored.
    expect(applyView(ctx, { filters: [{ propertyId: "paid", operator: "gt", value: 1 }] })).toHaveLength(4);
  });

  it("filters dates between two days, in either order, relative dates included", () => {
    const between = (value: string) => titles(applyView(ctx, { filters: [{ propertyId: "due", operator: "between", value }] }, now));
    expect(between("2026-10-01/2026-10-30")).toEqual(["EDF", "Assurance"]);
    expect(between("2026-10-30/2026-10-01")).toEqual(["EDF", "Assurance"]);
    expect(between("today/one_week_from_now")).toEqual(["Free", "Assurance"]);
    // A range without its end is not applied yet.
    expect(applyView(ctx, { filters: [{ propertyId: "due", operator: "between", value: "2026-10-01/" }] }, now)).toHaveLength(4);
  });

  it("filters dates relative to today: this week, this month, the past or next days", () => {
    const within = (value: string) => titles(applyView(ctx, { filters: [{ propertyId: "due", operator: "within", value }] }, now));
    // Thursday 29 October 2026: the week runs from Monday 26 to Sunday 1 November.
    expect(within("this:week")).toEqual(["Assurance"]);
    expect(within("this:month")).toEqual(["EDF", "Assurance"]);
    expect(within("this:year")).toEqual(["EDF", "Free", "Assurance"]);
    expect(within("next:7:day")).toEqual(["Free", "Assurance"]);
    expect(within("past:1:month")).toEqual(["EDF"]);
    expect(within("past_month")).toEqual(["EDF"]);
    expect(applyView(ctx, { filters: [{ propertyId: "due", operator: "within", value: "soon" }] }, now)).toHaveLength(4);
    expect(relativePeriodBounds("this:week", new Date(2026, 10, 1))).toEqual(["2026-10-26", "2026-11-01"]);
    expect(relativePeriodBounds("this:month", new Date(2026, 1, 10))).toEqual(["2026-02-01", "2026-02-28"]);
    expect(parseRelativePeriod("next_week")).toEqual({ direction: "next", count: 1, unit: "week" });
    expect(formatRelativePeriod({ direction: "past", count: 3, unit: "day" })).toBe("past:3:day");
    expect(formatRelativePeriod({ direction: "this", count: 3, unit: "month" })).toBe("this:month");
  });

  it("applies simple filters on top of the advanced filter", () => {
    const config = {
      simpleFilters: [{ propertyId: "due", operator: "within" as const, value: "this:month" }],
      filters: [
        { propertyId: "status", operator: "is" as const, value: "s2" },
        { propertyId: "amount", operator: "lt" as const, value: 50 },
      ],
      filterMode: "or" as const,
    };
    expect(titles(applyView(ctx, config, now))).toEqual(["EDF"]);
    expect(titles(applyView(ctx, { simpleFilters: config.simpleFilters }, now))).toEqual(["EDF", "Assurance"]);
    // New rows take the values of simple "is" filters, even when the advanced filter uses "or".
    const withStatus = { ...config, simpleFilters: [{ propertyId: "status", operator: "is" as const, value: "s1" }] };
    expect(initialValues(ctx, withStatus)).toEqual({ status: "s1" });
  });

  it("sorts on several columns, empty values last", () => {
    expect(titles(applyView(ctx, { sorts: [{ propertyId: "amount", direction: "desc" }] }))).toEqual(["EDF", "Assurance", "Free", "Éco"]);
    expect(titles(applyView(ctx, { sorts: [{ propertyId: "title", direction: "asc" }] }))).toEqual(["Assurance", "Éco", "EDF", "Free"]);
    // Select options sort in their own order.
    expect(
      titles(
        applyView(ctx, {
          sorts: [
            { propertyId: "status", direction: "asc" },
            { propertyId: "amount", direction: "asc" },
          ],
        }),
      ),
    ).toEqual(["Free", "Assurance", "EDF", "Éco"]);
  });

  it("groups and moves between groups", () => {
    const g = groupRows(status, rows, ctx);
    expect(g.map((x) => [x.label, titles(x.rows)])).toEqual([
      ["À payer", ["Free", "Assurance"]],
      ["Payée", ["EDF"]],
      ["Sans status", ["Éco"]],
    ]);
    const byOwner = groupRows(owner, rows, ctx);
    expect(byOwner.map((x) => [x.label, x.rows.length])).toEqual([
      ["Alice", 2],
      ["Boris", 2],
      ["Sans owner", 1],
    ]);
    expect(groupRows(due, rows, ctx).map((x) => x.label)).toEqual(["octobre 2026", "novembre 2026", "Sans due"]);
    expect(moveToGroup(status, "s1", "s1", "s2")).toBe("s2");
    expect(moveToGroup(owner, ["u1", "u2"], "u1", "")).toEqual(["u2"]);
    expect(moveToGroup(paid, false, "false", "true")).toBe(true);
  });

  it("status columns filter, sort and group by category, then by option", () => {
    const step = prop("step", "status", {
      options: [
        { id: "done", name: "Terminé", color: "green", group: "done" },
        { id: "todo", name: "À faire", color: "gray", group: "todo" },
        { id: "doing", name: "En cours", color: "blue", group: "in_progress" },
        { id: "idea", name: "Idée", color: "gray" },
      ],
    });
    const list = [row("A", { step: "done" }), row("B", { step: "idea" }), row("C", { step: "doing" }), row("D", { step: null }), row("E", { step: "todo" })];
    const c: ViewContext = { ...ctx, properties: [title, step], rows: list };
    expect(titles(applyView(c, { sorts: [{ propertyId: "step", direction: "asc" }] }))).toEqual(["E", "B", "C", "A", "D"]);
    expect(titles(applyView(c, { filters: [{ propertyId: "step", operator: "is", value: "doing" }] }))).toEqual(["C"]);
    expect(groupRows(step, list, c).map((g) => [g.label, titles(g.rows)])).toEqual([
      ["À faire", ["E"]],
      ["Idée", ["B"]],
      ["En cours", ["C"]],
      ["Terminé", ["A"]],
      ["Sans step", ["D"]],
    ]);
    expect(initialValues(c, { filters: [{ propertyId: "step", operator: "is", value: "doing" }] })).toEqual({ step: "doing" });
    expect(initialValues(c, {}, { prop: step, key: "done" })).toEqual({ step: "done" });
  });

  it("prefills a new row from the filters and the group", () => {
    const config = {
      filters: [
        { propertyId: "owner", operator: "contains" as const, value: "me" },
        { propertyId: "paid", operator: "unchecked" as const },
      ],
    };
    expect(initialValues(ctx, config, { prop: status, key: "s1" })).toEqual({ owner: ["u1"], paid: false, status: "s1" });
  });
});

describe("view search", () => {
  const note = prop("note", "text");
  const site = prop("site", "url");
  const tags = prop("tags", "multi_select", {
    options: [
      { id: "t1", name: "Énergie", color: "yellow" },
      { id: "t2", name: "Maison", color: "blue" },
    ],
  });
  const props = [title, note, site, tags, status, amount];
  const list = [
    row("Facture EDF", { note: "Relevé du compteur", site: "https://edf.fr", tags: ["t1", "t2"], status: "s2", amount: 120 }),
    row("Box Free", { note: null, site: "https://free.fr", tags: [], status: "s1", amount: 30 }),
    row("Électricien", { note: "Devis tableau", site: null, tags: ["t2"], status: null, amount: null }),
  ];
  const find = (q: string) => titles(searchRows(list, props, q));

  it("keeps every row when nothing is typed", () => {
    expect(find("  ")).toEqual(["Facture EDF", "Box Free", "Électricien"]);
  });
  it("matches the title, text and URL cells, case and accents ignored", () => {
    expect(find("electricien")).toEqual(["Électricien"]);
    expect(find("RELEVE")).toEqual(["Facture EDF"]);
    expect(find("free.fr")).toEqual(["Box Free"]);
  });
  it("matches the names of select, multi-select and status options", () => {
    expect(find("energie")).toEqual(["Facture EDF"]);
    expect(find("maison")).toEqual(["Facture EDF", "Électricien"]);
    expect(find("à payer")).toEqual(["Box Free"]);
  });
  it("needs every word, wherever each one is found", () => {
    expect(find("maison devis")).toEqual(["Électricien"]);
    expect(find("edf payée")).toEqual(["Facture EDF"]);
    expect(find("edf devis")).toEqual([]);
  });
  it("leaves out the other column types", () => {
    expect(find("120")).toEqual([]);
  });
});

describe("calendar", () => {
  it("places rows on their date column, over every day of a range", () => {
    const created = prop("created", "created_time");
    expect(calendarDateProp([title, created, due], null)?.id).toBe("due");
    expect(calendarDateProp([title, created, due], "created")?.id).toBe("created");
    expect(calendarDateProp([title, amount], null)).toBeUndefined();

    expect(rowDays(due, row("A", { due: { start: "2026-10-30" } }))).toEqual(["2026-10-30"]);
    expect(rowDays(due, row("B", { due: { start: "2026-10-30T09:00", end: "2026-11-02" } }))).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
    expect(rowDays(due, row("C", { due: null }))).toEqual([]);
  });

  it("moves dates by days, keeping the time", () => {
    expect(shiftDate("2026-10-30", 3)).toBe("2026-11-02");
    expect(shiftDate("2026-03-28T09:30", 2)).toBe("2026-03-30T09:30");
    expect(daysBetween("2026-10-30", "2026-11-02")).toBe(3);
    expect(daysBetween("2026-03-30", "2026-03-28")).toBe(-2);
  });
});
