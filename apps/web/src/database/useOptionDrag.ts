import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { clampOffsetY, dropIndexY, dropPlace, pitchOf, shiftOfY, slotOffsetY, type ListPlace } from "./listDrag";

const SETTLE_MS = 180;
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Moving the options of a select with the mouse, by their grip, as the table's columns move: the option, lifted,
 * follows the pointer, the others slide aside to open the place where it will land, and on release it glides into
 * that place before the new order is saved, with no flash back to the old order. Escape puts it back.
 *
 * The list's items carry `data-drag-item`: an option also `data-drag-id`, a status category's header
 * `data-drag-group`. An option only moves among the items of its `data-drag-segment` (the options ticked when a
 * multi-select opened stay first). `orderKey` changes once the new order is drawn; `onDrop` says whether it changes.
 */
export function useOptionDrag(listRef: RefObject<HTMLElement | null>, orderKey: string, onDrop: (id: string, place: ListPlace) => boolean) {
  const [dragging, setDragging] = useState<string | null>(null);
  // Takes the motion off the items once the new order is laid out, before it is painted.
  const pending = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  useLayoutEffect(() => {
    drop.current = onDrop;
  });
  useLayoutEffect(() => {
    pending.current?.();
  }, [orderKey]);
  useEffect(() => () => pending.current?.(), []);

  function startDrag(e: React.PointerEvent, id: string) {
    const list = listRef.current;
    if (!list || e.button !== 0 || e.pointerType === "touch") return;
    e.preventDefault();
    const els = [...list.querySelectorAll<HTMLElement>("[data-drag-item]")];
    const from = els.findIndex((el) => el.dataset.dragId === id);
    if (from < 0) return;
    const y0 = e.clientY;
    const s0 = list.scrollTop;
    const lr = list.getBoundingClientRect();
    const boxes = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top - lr.top + s0, height: r.height };
    });
    const segment = (el: HTMLElement) => el.dataset.dragSegment ?? "";
    const same = els.map((el) => segment(el) === segment(els[from]));
    let lo = same.indexOf(true);
    const hi = same.lastIndexOf(true);
    // Nothing lands above the first category's header.
    if (els[lo].dataset.dragId === undefined) lo++;
    const pitch = pitchOf(boxes, from);
    const lifted = els[from];
    let started = false;
    let to = from;
    let y = y0;
    let raf = 0;

    const update = () => {
      const dy = clampOffsetY(boxes, from, y - y0 + list.scrollTop - s0);
      lifted.style.transform = `translateY(${dy}px)`;
      const k = dropIndexY(boxes, from, dy, lo, hi);
      if (k === to) return;
      to = k;
      els.forEach((el, i) => {
        if (i === from) return;
        const s = shiftOfY(i, from, to, pitch);
        el.style.transform = s ? `translateY(${s}px)` : "";
      });
    };
    // Near the top or the bottom of a list longer than its box, it scrolls along.
    const autoScroll = () => {
      raf = requestAnimationFrame(autoScroll);
      const r = list.getBoundingClientRect();
      const edge = 24;
      const speed = y < r.top + edge ? -Math.ceil((r.top + edge - y) / 3) : y > r.bottom - edge ? Math.ceil((y - r.bottom + edge) / 3) : 0;
      if (!speed) return;
      const before = list.scrollTop;
      list.scrollTop += speed;
      if (list.scrollTop !== before) update();
    };
    const onMove = (ev: PointerEvent) => {
      y = ev.clientY;
      if (!started) {
        if (Math.abs(y - y0) < 3) return;
        started = true;
        document.body.classList.add("nt-dragging-option");
        for (const el of els) if (el !== lifted) el.dataset.optionShift = "";
        lifted.dataset.optionLifted = "";
        setDragging(id);
        raf = requestAnimationFrame(autoScroll);
      }
      update();
    };
    // The click that ends a drag picks nothing.
    const swallowClick = () => {
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !started) return;
      // Puts it back, without closing the menu.
      ev.preventDefault();
      ev.stopPropagation();
      to = from;
      onUp();
    };
    const clear = () => {
      if (pending.current === clear) pending.current = null;
      for (const el of els) {
        el.style.transform = "";
        delete el.dataset.optionShift;
        delete el.dataset.optionLifted;
        delete el.dataset.optionSettling;
      }
      setDragging(null);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey, true);
      cancelAnimationFrame(raf);
      if (!started) return;
      document.body.classList.remove("nt-dragging-option");
      swallowClick();
      // The option glides into its place (or back to its own), then the new order is saved.
      if (to === from) for (const el of els) if (el !== lifted) el.style.transform = "";
      lifted.dataset.optionSettling = "";
      lifted.style.transform = `translateY(${slotOffsetY(boxes, from, to)}px)`;
      const finish = () => {
        if (to === from) return clear();
        const place = dropPlace(
          els.map((el) => ({ id: el.dataset.dragId, group: el.dataset.dragGroup })),
          from,
          to,
        );
        pending.current = clear;
        if (!drop.current(id, place)) clear();
        // Should the new order never come, the list goes back to the old one.
        else setTimeout(() => pending.current === clear && clear(), 2000);
      };
      if (reducedMotion()) finish();
      else setTimeout(finish, SETTLE_MS);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey, true);
  }

  return { dragging, startDrag };
}
