import { describe, expect, it } from "vitest";
import { POPOVER_GAP, POPOVER_MARGIN, popoverPlacement } from "../src/database/popoverPlacement";

// A table cell 34 px high, in a window 800 px high.
const cell = (top: number) => ({ top, bottom: top + 34 });
const VIEWPORT = 800;

describe("a cell's popup editor", () => {
  it("opens under the cell when it fits", () => {
    expect(popoverPlacement(cell(100), 300, VIEWPORT)).toEqual({ side: "bottom", top: 134 + POPOVER_GAP });
  });

  it("opens above a cell near the bottom, its bottom edge against the cell", () => {
    const placed = popoverPlacement(cell(700), 300, VIEWPORT);
    expect(placed.side).toBe("top");
    // The bottom edge, where the filter input then sits, touches the cell.
    expect(placed.top + 300).toBe(700 - POPOVER_GAP);
  });

  it("stays above while the list shrinks as a filter is typed, still against the cell", () => {
    const first = popoverPlacement(cell(700), 300, VIEWPORT);
    // One option left: it would fit under the cell, but jumping there while typing would lose the row.
    const filtered = popoverPlacement(cell(700), 60, VIEWPORT, first.side);
    expect(filtered.side).toBe("top");
    expect(filtered.top + 60).toBe(700 - POPOVER_GAP);
  });

  it("moves above when what it shows grows past the bottom of the window", () => {
    expect(popoverPlacement(cell(400), 500, VIEWPORT, "bottom").side).toBe("top");
  });

  it("never goes past the top of the window", () => {
    expect(popoverPlacement(cell(120), 760, VIEWPORT).top).toBe(POPOVER_MARGIN);
  });
});
