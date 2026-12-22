import { describe, expect, it } from "vitest";
import { clampOffset, dropIndex, shiftOf, slotOffset } from "../src/database/columnDrag";

// Title (260), then four columns of 180, 100, 180, 200.
const widths = [260, 180, 100, 180, 200];

describe("dropIndex", () => {
  it("stays in place until its leading edge passes the middle of a neighbour", () => {
    expect(dropIndex(widths, 3, 0)).toBe(3);
    // Going left: its left edge (540) has to pass the middle of column 2 (490).
    expect(dropIndex(widths, 3, -40)).toBe(3);
    expect(dropIndex(widths, 3, -60)).toBe(2);
    // Going right: its right edge (440) has to pass the middle of column 2 (490).
    expect(dropIndex(widths, 1, 40)).toBe(1);
    expect(dropIndex(widths, 1, 60)).toBe(2);
  });

  it("goes as far as the pointer, both ways", () => {
    expect(dropIndex(widths, 4, -500)).toBe(1);
    expect(dropIndex(widths, 1, 500)).toBe(4);
  });

  it("reaches the last place with columns of the same width, held at the table's edge", () => {
    const same = [260, 180, 180, 180];
    expect(dropIndex(same, 2, clampOffset(same, 2, 1000))).toBe(3);
    expect(dropIndex(same, 2, clampOffset(same, 2, -1000))).toBe(0);
  });

  it("never jumps over the fixed title column", () => {
    expect(dropIndex(widths, 2, -1000, 0)).toBe(1);
    expect(dropIndex(widths, 2, -1000)).toBe(0);
  });
});

describe("slotOffset", () => {
  it("is the width of the columns passed over", () => {
    expect(slotOffset(widths, 3, 3)).toBe(0);
    expect(slotOffset(widths, 3, 1)).toBe(-280);
    expect(slotOffset(widths, 1, 3)).toBe(280);
    expect(slotOffset(widths, 1, 4)).toBe(480);
  });
});

describe("shiftOf", () => {
  it("slides the columns between the old and new places by the moved column's width", () => {
    // Column 1 (180 wide) over place 3: columns 2 and 3 slide left, the others stay.
    expect([0, 1, 2, 3, 4].filter((i) => i !== 1).map((i) => shiftOf(i, 1, 3, 180))).toEqual([0, -180, -180, 0]);
    // Column 4 (200 wide) over place 2: columns 2 and 3 slide right.
    expect([0, 1, 2, 3].map((i) => shiftOf(i, 4, 2, 200))).toEqual([0, 0, 200, 200]);
  });
});

describe("clampOffset", () => {
  it("keeps the column inside the table", () => {
    expect(clampOffset(widths, 1, -1000)).toBe(-260);
    expect(clampOffset(widths, 1, 1000)).toBe(480);
    expect(clampOffset(widths, 1, 50)).toBe(50);
  });
});
