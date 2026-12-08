import { useLayoutEffect, useRef, type RefObject } from "react";

const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Where a moving element starts from when it had no place before (it was hidden, or is new), and how it lands. */
export interface FlipLanding {
  key: string;
  /** Its start, in the container's coordinates (see `flipRect`). */
  from: { x: number; y: number };
}

/** An element's place inside the container, unaffected by the page's or the container's own scrolling. */
export function flipRect(container: HTMLElement, el: Element) {
  const c = container.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - c.left + container.scrollLeft, y: r.top - c.top + container.scrollTop };
}

/**
 * Glides the elements of `container` that carry `data-flip` to their new place when a render moves them, rather than
 * letting them jump (the FLIP technique: the element is laid out at once where it goes, then drawn from where it was).
 * `landing` names an element that had no place before and where it comes from: it lands with a small settle.
 * Nothing moves when the system asks to reduce motion.
 */
export function useFlip(container: RefObject<HTMLElement | null>, landing?: RefObject<FlipLanding | null>) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const before = places.current;
    const now = new Map<string, { x: number; y: number }>();
    const still = reducedMotion();
    const land = landing?.current ?? null;
    if (landing) landing.current = null;
    for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = el.dataset.flip!;
      if (el.offsetParent === null) continue; // hidden
      for (const a of el.getAnimations()) if (a.id === "nt-flip") a.cancel();
      const at = flipRect(root, el);
      now.set(key, at);
      if (still) continue;
      if (land && land.key === key) {
        const dx = land.from.x - at.x;
        const dy = land.from.y - at.y;
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(1.03)`, boxShadow: "0 12px 28px -8px rgb(0 0 0 / 0.35)" },
            { transform: "none", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.05)" },
          ],
          { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)", id: "nt-flip" },
        );
        continue;
      }
      const was = before.get(key);
      if (!was) continue;
      const dx = was.x - at.x;
      const dy = was.y - at.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 200,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        id: "nt-flip",
      });
    }
    places.current = now;
  });
}
