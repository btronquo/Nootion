import { describe, expect, it } from "vitest";
import { clampWidth, defaultWidth, isCompact } from "../src/database/columnWidth";

describe("database column widths", () => {
  it("starts a checkbox column condensed, with its icon alone in the header", () => {
    expect(defaultWidth("checkbox")).toBeLessThan(defaultWidth("text"));
    expect(isCompact(defaultWidth("checkbox"))).toBe(true);
  });

  it("names every other column in its header", () => {
    for (const type of ["title", "text", "number", "select", "date"] as const) expect(isCompact(defaultWidth(type))).toBe(false);
  });

  it("lets a checkbox column be resized down to its box", () => {
    expect(clampWidth("checkbox", 10)).toBe(defaultWidth("checkbox"));
    expect(clampWidth("text", 10)).toBe(80);
    expect(clampWidth("text", 5000)).toBe(1200);
    expect(clampWidth("checkbox", 123.4)).toBe(123);
  });
});
