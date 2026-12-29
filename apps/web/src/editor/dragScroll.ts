import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/** How close to the top or the bottom of the page the pointer must be, while a block is dragged, for the page to scroll. */
export const DRAG_EDGE_ZONE = 72;
/** The fastest the page scrolls while a block is dragged, in pixels per frame. */
export const DRAG_MAX_SPEED = 36;

/**
 * How far the page scrolls in a frame while a block is dragged with the pointer at `y`: nothing away from its top and
 * bottom, then faster the nearer the pointer is to an edge, and the further past it (over the bar above the page).
 * Negative upwards.
 */
export function dragEdgeSpeed(y: number, top: number, bottom: number, zone = DRAG_EDGE_ZONE): number {
  // A short box: the zones shrink so that its middle still drops without scrolling.
  const z = Math.min(zone, (bottom - top) / 4);
  if (z <= 0) return 0;
  const speed = (depth: number) => Math.min(DRAG_MAX_SPEED, Math.ceil((depth * depth) / (z * 4)) + 1);
  if (y < top + z) return -speed(top + z - y);
  if (y > bottom - z) return speed(y - (bottom - z));
  return 0;
}

/** Pixels a wheel event asks to scroll vertically, whatever unit it counts in. */
export function wheelPixels(e: Pick<WheelEvent, "deltaY" | "deltaMode">, pageHeight: number): number {
  if (e.deltaMode === 1) return e.deltaY * 16;
  if (e.deltaMode === 2) return e.deltaY * pageHeight;
  return e.deltaY;
}

/** The box the editor scrolls in: the page (<main>), a side panel, or the window. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/**
 * While a block (or a selection) is dragged, the page scrolls when the pointer nears its top or its bottom, and with
 * the mouse wheel: a block could only be dropped where the page already showed, so it couldn't go to the top or the
 * bottom of a long page in one move.
 *
 * The browser doesn't do it itself, or barely: Chrome and the desktop app scroll only with the pointer in the last few
 * pixels of the page, and the Windows drag loop keeps the wheel from scrolling. When the wheel does reach the page
 * during a drag, it scrolls the page here.
 */
export const DragScroll = Extension.create({
  name: "dragScroll",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("dragScroll"),
        view(view) {
          let frame = 0;
          let scroller: HTMLElement | null = null;
          let y = -1;

          const tick = () => {
            frame = 0;
            if (!scroller || view.isDestroyed) return;
            const isWindow = scroller === document.scrollingElement;
            const r = isWindow ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
            // Not past the window either: the pointer is in it while the browser sends where it is.
            const speed = y < 0 ? 0 : dragEdgeSpeed(y, Math.max(r.top, 0), Math.min(r.bottom, window.innerHeight));
            if (speed) scroller.scrollTop += speed;
            frame = requestAnimationFrame(tick);
          };
          const stop = () => {
            cancelAnimationFrame(frame);
            frame = 0;
            scroller = null;
            y = -1;
            document.removeEventListener("dragover", onOver, true);
            document.removeEventListener("drop", stop, true);
            document.removeEventListener("dragend", stop, true);
            window.removeEventListener("wheel", onWheel, { capture: true });
          };
          const onOver = (e: DragEvent) => {
            y = e.clientY;
          };
          const onWheel = (e: WheelEvent) => {
            if (!scroller || e.defaultPrevented) return;
            e.preventDefault();
            scroller.scrollTop += wheelPixels(e, scroller.clientHeight);
          };
          const onStart = () => {
            // A drag that the editor took: a block from its handle, or selected text. Set in this same dragstart
            // (the handle's own listener runs first, on the handle).
            queueMicrotask(() => {
              if (view.isDestroyed || !view.dragging || scroller) return;
              scroller = scrollerOf(view.dom);
              document.addEventListener("dragover", onOver, true);
              document.addEventListener("drop", stop, true);
              document.addEventListener("dragend", stop, true);
              window.addEventListener("wheel", onWheel, { capture: true, passive: false });
              frame = requestAnimationFrame(tick);
            });
          };
          document.addEventListener("dragstart", onStart);
          return {
            destroy() {
              document.removeEventListener("dragstart", onStart);
              stop();
            },
          };
        },
      }),
    ];
  },
});
