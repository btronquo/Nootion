import { useEffect, type RefObject } from "react";

/** How close to an edge of a code block the pointer must be, while it selects, for the block to scroll. */
export const EDGE_ZONE = 24;
/** The fastest it scrolls, in pixels per frame. */
export const MAX_SPEED = 40;

/**
 * How far a code block scrolls sideways in a frame while text is selected with the mouse at `x`: nothing away from
 * its edges, then faster the nearer the pointer is to an edge, and the further past it.
 * Negative to the left.
 */
export function edgeSpeed(x: number, left: number, right: number, zone = EDGE_ZONE): number {
  const speed = (depth: number) => Math.min(MAX_SPEED, Math.ceil(depth / 3));
  if (right - left <= zone * 2) return 0;
  if (x < left + zone) return -speed(left + zone - x);
  if (x > right - zone) return speed(x - (right - zone));
  return 0;
}

type CaretDocument = Document & {
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

/** Where the caret would go at a point, as a DOM position. */
function caretAt(x: number, y: number): [Node, number] | null {
  const doc = document as CaretDocument;
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    return p ? [p.offsetNode, p.offset] : null;
  }
  const r = doc.caretRangeFromPoint?.(x, y);
  return r ? [r.startContainer, r.startOffset] : null;
}

/**
 * While text is selected with the mouse in a code block whose long lines scroll sideways, scrolls it when the
 * pointer nears or passes its left or right edge, and stretches the selection to the text that comes into view
 * (the browser stretches it only when the mouse moves). The editor reads the stretched selection as usual.
 */
export function useSelectionEdgeScroll(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let x = 0;
    let y = 0;

    const tick = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const speed = edgeSpeed(x, r.left, r.right);
      if (!speed) return;
      const before = el.scrollLeft;
      el.scrollLeft += speed;
      if (el.scrollLeft === before) return;
      // A point just inside the block, on the line under the pointer: its text is the one now in view.
      const inner = el.getBoundingClientRect();
      const bottom = inner.top + el.clientTop + el.clientHeight;
      const px = Math.min(Math.max(x, inner.left + 2), inner.right - 2);
      const py = Math.min(Math.max(y, inner.top + 2), bottom - 2);
      const at = caretAt(px, py);
      const sel = document.getSelection();
      if (at && sel?.rangeCount && el.contains(at[0]) && el.contains(sel.anchorNode)) {
        try {
          sel.extend(at[0], at[1]);
        } catch {
          // The selection moved elsewhere meanwhile.
        }
      }
      frame = requestAnimationFrame(tick);
    };

    const move = (e: PointerEvent) => {
      if (!(e.buttons & 1)) return stop();
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      window.removeEventListener("blur", stop);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType !== "mouse") return;
      // Nothing to scroll: short lines, or lines wrapped.
      if (el.scrollWidth <= el.clientWidth + 1) return;
      // On the scrollbar, which scrolls by itself.
      if (e.clientY >= el.getBoundingClientRect().top + el.clientTop + el.clientHeight) return;
      stop();
      x = e.clientX;
      y = e.clientY;
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", stop);
      window.addEventListener("blur", stop);
    };
    el.addEventListener("pointerdown", down);
    return () => {
      el.removeEventListener("pointerdown", down);
      stop();
    };
  }, [ref]);
}
