/** A press held longer than this is a long press: it keeps the browser's own behaviour (caret, word selection). */
export const LONG_PRESS_MS = 500;
/** A finger that moves further than this (in CSS pixels) scrolls or selects: it is not a tap. */
export const TAP_SLOP_PX = 10;

export type Point = { x: number; y: number; time: number };

/** Whether a touch that started at `start` and ended at `end` is a plain tap, neither a long press nor a drag. */
export function isTap(start: Point, end: Point): boolean {
  return end.time - start.time < LONG_PRESS_MS && Math.hypot(end.x - start.x, end.y - start.y) <= TAP_SLOP_PX;
}
