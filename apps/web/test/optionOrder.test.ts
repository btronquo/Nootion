import { describe, expect, it } from "vitest";
import type { SelectOption } from "@nootion/shared";
import { canMove, moveOption, moveOptionTo, pinnedFirst, startIndex } from "../src/database/optionOrder";

const opt = (id: string): SelectOption => ({ id, name: id, color: "gray" });
const options = ["a", "b", "c", "d", "e"].map(opt);
const ids = (list: SelectOption[]) => list.map((o) => o.id);

describe("pinnedFirst", () => {
  it("keeps the column's order when nothing is selected", () => {
    expect(ids(pinnedFirst(options, []))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("lists the selected options first, both parts in the column's order", () => {
    expect(ids(pinnedFirst(options, ["d", "b"]))).toEqual(["b", "d", "a", "c", "e"]);
  });

  it("ignores ids of options that no longer exist", () => {
    expect(ids(pinnedFirst(options, ["gone", "c"]))).toEqual(["c", "a", "b", "d", "e"]);
  });

  it("keeps that order once the list is filtered", () => {
    const filtered = pinnedFirst(options, ["e"]).filter((o) => o.id !== "b");
    expect(ids(filtered)).toEqual(["e", "a", "c", "d"]);
  });
});

describe("startIndex", () => {
  it("starts on the first option", () => {
    expect(startIndex(options, undefined)).toBe(0);
  });

  it("starts on the exact match", () => {
    expect(startIndex(options, "c")).toBe(2);
  });

  it("falls back to the first option when the match is not listed", () => {
    expect(startIndex(options, "z")).toBe(0);
  });
});

describe("moveOption", () => {
  it("moves an option one place up or down, keeping its id", () => {
    expect(ids(moveOption(options, false, "c", -1))).toEqual(["a", "c", "b", "d", "e"]);
    expect(ids(moveOption(options, false, "c", 1))).toEqual(["a", "b", "d", "c", "e"]);
  });

  it("leaves the list as it is at either end", () => {
    expect(moveOption(options, false, "a", -1)).toBe(options);
    expect(moveOption(options, false, "e", 1)).toBe(options);
    expect(canMove(options, false, "a", -1)).toBe(false);
    expect(canMove(options, false, "a", 1)).toBe(true);
  });

  it("moves a status option within its category", () => {
    const status: SelectOption[] = [
      { ...opt("t1"), group: "todo" },
      { ...opt("d1"), group: "done" },
      { ...opt("t2"), group: "todo" },
      { ...opt("p1"), group: "in_progress" },
    ];
    expect(ids(moveOption(status, true, "t2", -1))).toEqual(["t2", "d1", "t1", "p1"]);
    expect(moveOption(status, true, "p1", -1)).toBe(status);
    expect(moveOption(status, true, "d1", 1)).toBe(status);
  });
});

describe("moveOptionTo", () => {
  it("puts an option dragged down after the target, dragged up before it", () => {
    expect(ids(moveOptionTo(options, false, "b", "d"))).toEqual(["a", "c", "d", "b", "e"]);
    expect(ids(moveOptionTo(options, false, "d", "b"))).toEqual(["a", "d", "b", "c", "e"]);
    expect(moveOptionTo(options, false, "b", "b")).toBe(options);
  });

  it("moves a status option dropped on another category into it", () => {
    const status: SelectOption[] = [
      { ...opt("t1"), group: "todo" },
      { ...opt("d1"), group: "done" },
    ];
    const next = moveOptionTo(status, true, "t1", "d1");
    expect(next.map((o) => [o.id, o.group])).toEqual([
      ["d1", "done"],
      ["t1", "done"],
    ]);
  });
});
