import { useSyncExternalStore } from "react";

/**
 * How scrollbars show, chosen per device (My account › Appearance):
 * - "auto": thin, in the theme's greys, seen only while the pointer is over what scrolls or while it scrolls;
 * - "always": thin, in the theme's greys, always seen;
 * - "hidden": not drawn at all (the wheel, the keyboard and the finger still scroll).
 * The styles are in index.css, keyed on the data-scrollbars attribute of the page.
 */
export type ScrollbarsChoice = "auto" | "always" | "hidden";

export const SCROLLBARS_CHOICES: readonly ScrollbarsChoice[] = ["auto", "always", "hidden"];

const KEY = "nootion-scrollbars";
/** How long a scrollbar stays seen after the last scroll, in "auto". */
export const SCROLLING_HOLD_MS = 900;

/** A saved value, or "auto" for anything else (nothing saved, an old or unknown value). */
export function parseScrollbars(raw: string | null | undefined): ScrollbarsChoice {
  return raw === "always" || raw === "hidden" ? raw : "auto";
}

function read(): ScrollbarsChoice {
  try {
    return parseScrollbars(localStorage.getItem(KEY));
  } catch {
    return "auto";
  }
}

let current: ScrollbarsChoice = read();
const listeners = new Set<() => void>();

export function getScrollbars() {
  return current;
}

export function useScrollbars(): ScrollbarsChoice {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function setScrollbars(choice: ScrollbarsChoice) {
  current = choice;
  try {
    if (choice === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Applied for this visit only.
  }
  apply();
  listeners.forEach((l) => l());
}

function apply() {
  document.documentElement.dataset.scrollbars = current;
}

/**
 * Whether an element may be marked. Not inside an editor: the editor watches its own elements and
 * would take a changed attribute for an edit.
 */
export function markable(el: Element) {
  return !el.closest(".ProseMirror");
}

/** Whether an element has a bar of its own: content that overflows, and lets it scroll. */
function scrolls(el: Element) {
  const x = el.scrollWidth > el.clientWidth + 1;
  const y = el.scrollHeight > el.clientHeight + 1;
  if (!x && !y) return false;
  if (el === document.documentElement) return true;
  const style = getComputedStyle(el);
  const can = (v: string) => v === "auto" || v === "scroll";
  return (x && can(style.overflowX)) || (y && can(style.overflowY));
}

/**
 * Applies the choice, and in "auto" marks what shows its bar:
 * - data-nt-hover on what scrolls under the mouse (Chromium does not redraw a bar when only :hover changes);
 * - data-nt-scrolling on what scrolls, for a moment.
 */
export function initScrollbars() {
  apply();
  let hovered: Element[] = [];
  const setHovered = (next: Element[]) => {
    for (const el of hovered) if (!next.includes(el)) el.removeAttribute("data-nt-hover");
    for (const el of next) if (!hovered.includes(el)) el.setAttribute("data-nt-hover", "");
    hovered = next;
  };
  document.addEventListener(
    "pointerover",
    (e) => {
      if (current !== "auto" || e.pointerType !== "mouse") return setHovered([]);
      const next: Element[] = [];
      for (let el = e.target instanceof Element ? e.target : null; el; el = el.parentElement) {
        if (markable(el) && scrolls(el)) next.push(el);
      }
      // Over something drawn on top (a menu, a block's handle) that is not inside: still over it.
      for (const el of hovered) {
        if (next.includes(el) || !el.isConnected) continue;
        const r = el.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) next.push(el);
      }
      setHovered(next);
    },
    { capture: true, passive: true },
  );
  // The mouse left the window.
  document.documentElement.addEventListener("pointerleave", () => setHovered([]));
  const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  document.addEventListener(
    "scroll",
    (e) => {
      if (current !== "auto") return;
      const el = e.target instanceof Element ? e.target : document.documentElement;
      if (!markable(el)) return;
      const timer = timers.get(el);
      if (timer) clearTimeout(timer);
      else el.setAttribute("data-nt-scrolling", "");
      timers.set(
        el,
        setTimeout(() => {
          timers.delete(el);
          el.removeAttribute("data-nt-scrolling");
        }, SCROLLING_HOLD_MS),
      );
    },
    { capture: true, passive: true },
  );
  // Changed in another window of the app.
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    current = parseScrollbars(e.newValue);
    apply();
    listeners.forEach((l) => l());
  });
}
