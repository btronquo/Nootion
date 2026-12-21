import { describe, expect, it } from "vitest";
import { canFill, copyValue, fillRange, sameValue } from "../src/database/fillDrag";

const order = ["a", "b", "c", "d", "e"];

describe("fillRange", () => {
  it("takes the rows after the cell, down to the one the handle is on", () => {
    expect(fillRange(order, "b", "d")).toEqual(["c", "d"]);
    expect(fillRange(order, "a", "e")).toEqual(["b", "c", "d", "e"]);
  });

  it("goes up as well", () => {
    expect(fillRange(order, "d", "b")).toEqual(["b", "c"]);
  });

  it("is empty on the cell itself or off the rows shown", () => {
    expect(fillRange(order, "c", "c")).toEqual([]);
    expect(fillRange(order, "c", null)).toEqual([]);
    expect(fillRange(order, "c", "z")).toEqual([]);
    expect(fillRange(order, "z", "c")).toEqual([]);
  });
});

describe("canFill", () => {
  it("leaves out the columns the database computes", () => {
    expect(canFill("text")).toBe(true);
    expect(canFill("title")).toBe(true);
    expect(canFill("select")).toBe(true);
    expect(canFill("formula")).toBe(false);
    expect(canFill("unique_id")).toBe(false);
    expect(canFill("button")).toBe(false);
  });
});

describe("sameValue", () => {
  it("compares lists by their items and takes empty values as one", () => {
    expect(sameValue(["x", "y"], ["x", "y"])).toBe(true);
    expect(sameValue(["x"], ["y"])).toBe(false);
    expect(sameValue(null, undefined)).toBe(true);
    expect(sameValue("", null)).toBe(true);
    expect(sameValue([], null)).toBe(true);
    expect(sameValue(0, null)).toBe(false);
    expect(sameValue(false, null)).toBe(false);
  });
});

describe("copyValue", () => {
  it("doesn't share lists between rows", () => {
    const v = ["x"];
    const c = copyValue(v);
    expect(c).toEqual(v);
    expect(c).not.toBe(v);
    expect(copyValue("t")).toBe("t");
  });
});
