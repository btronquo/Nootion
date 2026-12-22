import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * Keyboard navigation of a table view, as in a spreadsheet: the arrow keys go from cell to cell, Enter edits,
 * and the whole grid is a single tab stop (a "roving" tabindex: only the last focused cell can be tabbed to).
 */

export interface GridPos {
  row: number;
  col: number;
}

export interface GridKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/**
 * The cell a key moves to, in a grid of `rows` rows of `cols` cells; null when the key doesn't move
 * (or would leave the grid: Tab on the last cell goes on to what follows the table).
 */
export function gridMove(pos: GridPos, size: { rows: number; cols: number }, e: GridKey): GridPos | null {
  const { rows, cols } = size;
  if (rows <= 0 || cols <= 0 || e.altKey) return null;
  const mod = !!(e.ctrlKey || e.metaKey);
  const at = (row: number, col: number) => (row === pos.row && col === pos.col ? null : { row, col });
  switch (e.key) {
    case "ArrowUp":
      return mod ? at(0, pos.col) : pos.row > 0 ? at(pos.row - 1, pos.col) : null;
    case "ArrowDown":
      return mod ? at(rows - 1, pos.col) : pos.row < rows - 1 ? at(pos.row + 1, pos.col) : null;
    case "ArrowLeft":
      return mod ? at(pos.row, 0) : pos.col > 0 ? at(pos.row, pos.col - 1) : null;
    case "ArrowRight":
      return mod ? at(pos.row, cols - 1) : pos.col < cols - 1 ? at(pos.row, pos.col + 1) : null;
    case "Home":
      return mod ? at(0, 0) : at(pos.row, 0);
    case "End":
      return mod ? at(rows - 1, cols - 1) : at(pos.row, cols - 1);
    case "Tab": {
      if (mod) return null;
      // Along the row, then on to the next one; out of the grid past its first or last cell.
      const i = pos.row * cols + pos.col + (e.shiftKey ? -1 : 1);
      if (i < 0 || i >= rows * cols) return null;
      return { row: Math.floor(i / cols), col: i % cols };
    }
    default:
      return null;
  }
}

/**
 * Whether a key typed on a cell starts editing it with that character, as in a spreadsheet: a printable
 * character, without a shortcut modifier (AltGr, which some keyboards need for @ or €, still types).
 */
export function typesIntoCell(e: GridKey & { altGraph?: boolean; isComposing?: boolean }): boolean {
  if (e.isComposing || e.key.length !== 1 || e.key === " ") return false;
  if (e.altGraph) return true;
  return !e.ctrlKey && !e.metaKey && !e.altKey;
}

/** Identifies a cell of the grid: its row and its column. */
export const cellKey = (rowId: string, propId: string) => `${rowId}\u0001${propId}`;

/** Which cell of a grid is its tab stop; cells subscribe to it, so a move redraws only the two cells concerned. */
export interface GridNavStore {
  get: () => string | null;
  set: (key: string | null) => void;
  subscribe: (fn: () => void) => () => void;
}

export function createGridNavStore(): GridNavStore {
  let active: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => active,
    set: (key) => {
      if (key === active) return;
      active = key;
      for (const fn of listeners) fn();
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const GridNavContext = createContext<GridNavStore | null>(null);

const noSubscribe = () => () => undefined;

/**
 * Within a table: whether this cell is the grid's tab stop. Outside of one (a row's property panel, a board):
 * null, and the cell keeps its own tab stop.
 */
export function useGridCell(rowId: string, propId: string): { tabStop: boolean; key: string } | null {
  const store = useContext(GridNavContext);
  const key = cellKey(rowId, propId);
  const tabStop = useSyncExternalStore(store?.subscribe ?? noSubscribe, () => store?.get() === key);
  return store ? { tabStop, key } : null;
}
