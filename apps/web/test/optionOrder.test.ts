import { describe, expect, it } from "vitest";
import type { SelectOption } from "@nootion/shared";
import { pinnedFirst, startIndex } from "../src/database/optionOrder";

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
