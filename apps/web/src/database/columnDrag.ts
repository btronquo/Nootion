// Geometry of a table column moved with the mouse (DatabaseTable.tsx): where it lands, and how the others make room.

/** Left edge of each column, from their widths. */
export function columnLefts(widths: number[]): number[] {
  const lefts: number[] = [];
  let x = 0;
  for (const w of widths) {
    lefts.push(x);
    x += w;
  }
  return lefts;
}

/** How far the moved column can go: from the table's left edge to its right edge. */
export function clampOffset(widths: number[], from: number, dx: number): number {
  const lefts = columnLefts(widths);
  const total = widths.reduce((a, b) => a + b, 0);
  return Math.max(-lefts[from], Math.min(total - lefts[from] - widths[from], dx));
}

/**
 * The place the column at `from`, moved by `dx` pixels, would take. Its leading edge (the right one going right, the
 * left one going left) passing the middle of a neighbour takes that neighbour's place, so both ends of the table can
 * be reached even though the column can't go past them. A column that must stay where it is (`fixed`, the title) is
 * never jumped over.
 */
export function dropIndex(widths: number[], from: number, dx: number, fixed = -1): number {
  const lefts = columnLefts(widths);
  const left = lefts[from] + dx;
  const right = left + widths[from];
  let k = from;
  for (let j = 0; j < widths.length; j++) {
    const middle = lefts[j] + widths[j] / 2;
    if (j > from && dx > 0 && right > middle) k++;
    if (j < from && dx < 0 && left < middle) k--;
  }
  if (fixed >= 0 && fixed !== from) k = from > fixed ? Math.max(k, fixed + 1) : Math.min(k, fixed - 1);
  return k;
}

/** How far the column at `from` moves to reach place `to`. */
export function slotOffset(widths: number[], from: number, to: number): number {
  const lefts = columnLefts(widths);
  return to > from ? lefts[to] + widths[to] - lefts[from] - widths[from] : lefts[to] - lefts[from];
}

/** How far another column (at `i`) slides aside while the one at `from` is over place `to`. */
export function shiftOf(i: number, from: number, to: number, width: number): number {
  if (from < i && i <= to) return -width;
  if (to <= i && i < from) return width;
  return 0;
}
