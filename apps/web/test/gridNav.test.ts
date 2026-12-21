import { describe, expect, it } from "vitest";
import { cellKey, createGridNavStore, gridMove, typesIntoCell } from "../src/database/gridNav";

const size = { rows: 3, cols: 4 };
const move = (row: number, col: number, key: string, mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) =>
  gridMove({ row, col }, size, { key, ...mods });

describe("gridMove", () => {
  it("moves one cell with the arrow keys", () => {
    expect(move(1, 1, "ArrowUp")).toEqual({ row: 0, col: 1 });
    expect(move(1, 1, "ArrowDown")).toEqual({ row: 2, col: 1 });
    expect(move(1, 1, "ArrowLeft")).toEqual({ row: 1, col: 0 });
    expect(move(1, 1, "ArrowRight")).toEqual({ row: 1, col: 2 });
  });

  it("stops at the edges of the grid", () => {
    expect(move(0, 1, "ArrowUp")).toBeNull();
    expect(move(2, 1, "ArrowDown")).toBeNull();
    expect(move(1, 0, "ArrowLeft")).toBeNull();
    expect(move(1, 3, "ArrowRight")).toBeNull();
  });

  it("jumps to the edge with Ctrl or Cmd", () => {
    expect(move(2, 1, "ArrowUp", { ctrlKey: true })).toEqual({ row: 0, col: 1 });
    expect(move(0, 1, "ArrowDown", { metaKey: true })).toEqual({ row: 2, col: 1 });
    expect(move(1, 2, "ArrowLeft", { ctrlKey: true })).toEqual({ row: 1, col: 0 });
    expect(move(1, 0, "ArrowRight", { ctrlKey: true })).toEqual({ row: 1, col: 3 });
    expect(move(0, 1, "ArrowUp", { ctrlKey: true })).toBeNull();
  });

  it("goes to the start or end of the row with Home and End, of the grid with Ctrl", () => {
    expect(move(1, 2, "Home")).toEqual({ row: 1, col: 0 });
    expect(move(1, 2, "End")).toEqual({ row: 1, col: 3 });
    expect(move(1, 2, "Home", { ctrlKey: true })).toEqual({ row: 0, col: 0 });
    expect(move(1, 2, "End", { ctrlKey: true })).toEqual({ row: 2, col: 3 });
  });

  it("walks along the row with Tab, on to the next row, and leaves the grid past its ends", () => {
    expect(move(0, 1, "Tab")).toEqual({ row: 0, col: 2 });
    expect(move(0, 3, "Tab")).toEqual({ row: 1, col: 0 });
    expect(move(1, 0, "Tab", { shiftKey: true })).toEqual({ row: 0, col: 3 });
    expect(move(2, 3, "Tab")).toBeNull();
    expect(move(0, 0, "Tab", { shiftKey: true })).toBeNull();
  });

  it("leaves other keys and Alt combinations to the browser", () => {
    expect(move(1, 1, "a")).toBeNull();
    expect(move(1, 1, "Enter")).toBeNull();
    expect(move(1, 1, "ArrowDown", { altKey: true })).toBeNull();
    expect(gridMove({ row: 0, col: 0 }, { rows: 0, cols: 4 }, { key: "ArrowDown" })).toBeNull();
  });
});

describe("typesIntoCell", () => {
  it("starts editing on a printable character", () => {
    expect(typesIntoCell({ key: "a" })).toBe(true);
    expect(typesIntoCell({ key: "É", shiftKey: true })).toBe(true);
    expect(typesIntoCell({ key: "5" })).toBe(true);
  });

  it("ignores shortcuts, named keys, space and characters being composed", () => {
    expect(typesIntoCell({ key: "c", ctrlKey: true })).toBe(false);
    expect(typesIntoCell({ key: "v", metaKey: true })).toBe(false);
    expect(typesIntoCell({ key: "x", altKey: true })).toBe(false);
    expect(typesIntoCell({ key: "ArrowDown" })).toBe(false);
    expect(typesIntoCell({ key: "Enter" })).toBe(false);
    expect(typesIntoCell({ key: " " })).toBe(false);
    expect(typesIntoCell({ key: "a", isComposing: true })).toBe(false);
  });

  it("lets AltGr type (@ or € on some keyboards)", () => {
    expect(typesIntoCell({ key: "@", ctrlKey: true, altKey: true, altGraph: true })).toBe(true);
  });
});

describe("createGridNavStore", () => {
  it("notifies only when the tab stop changes", () => {
    const store = createGridNavStore();
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.set(cellKey("r1", "p1"));
    store.set(cellKey("r1", "p1"));
    store.set(cellKey("r2", "p1"));
    expect(calls).toBe(2);
    expect(store.get()).toBe(cellKey("r2", "p1"));
    off();
    store.set(null);
    expect(calls).toBe(2);
  });

  it("keeps rows and columns apart in a cell's key", () => {
    expect(cellKey("ab", "c")).not.toBe(cellKey("a", "bc"));
  });
});
