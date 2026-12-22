/** Which side of its anchor a popover opens on. */
export type PopoverSide = "bottom" | "top";

/** Gap between the anchor and the panel, and the smallest margin kept to the window's edges. */
export const POPOVER_GAP = 4;
export const POPOVER_MARGIN = 8;

/**
 * Where a popover of the given height goes against its anchor. It opens under the anchor, or above it when it
 * would leave the window at the bottom. `previous` is the side it already opened on: once above, it stays above
 * while it is open (a list that shrinks as a filter is typed must not jump under the cell), so only its top moves,
 * to keep its bottom edge, where the filter input then sits, against the anchor.
 */
export function popoverPlacement(
  anchor: { top: number; bottom: number },
  height: number,
  viewportHeight: number,
  previous?: PopoverSide,
): { side: PopoverSide; top: number } {
  const fitsBelow = anchor.bottom + POPOVER_GAP + height <= viewportHeight;
  const side: PopoverSide = previous === "top" || !fitsBelow ? "top" : "bottom";
  const top = side === "top" ? Math.max(POPOVER_MARGIN, anchor.top - height - POPOVER_GAP) : anchor.bottom + POPOVER_GAP;
  return { side, top };
}
