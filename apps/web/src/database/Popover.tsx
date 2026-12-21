import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { POPOVER_MARGIN, popoverPlacement, type PopoverSide } from "./popoverPlacement";

const SideContext = createContext<PopoverSide>("bottom");

/**
 * The side of its anchor the enclosing popover opened on. An editor with a filter input puts it at the bottom when
 * the popover opens above, so the input stays against the cell being edited and the list grows away from it.
 */
export const usePopoverSide = () => useContext(SideContext);

/** Floating panel anchored under an element (above it when there is no room below). Closes on outside click and Escape. */
export function Popover({
  anchor,
  onClose,
  children,
  width: wanted = 260,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  // Never wider than a phone screen.
  const width = Math.min(wanted, window.innerWidth - 16);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; side: PopoverSide } | null>(null);
  const side = useRef<PopoverSide | undefined>(undefined);

  useLayoutEffect(() => {
    if (!anchor) return;
    side.current = undefined;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const height = ref.current?.offsetHeight ?? 200;
      const placed = popoverPlacement(r, height, window.innerHeight, side.current);
      side.current = placed.side;
      setPos((p) => {
        const left = Math.max(POPOVER_MARGIN, Math.min(r.left, window.innerWidth - width - POPOVER_MARGIN));
        return p && p.left === left && p.top === placed.top && p.side === placed.side ? p : { left, top: placed.top, side: placed.side };
      });
    };
    place();
    // The anchor can grow while the panel is open (an equation drawn as it is typed): the panel follows it.
    // The panel itself changes height too (a list filtered as it is typed, results that arrive): opened above,
    // it moves so its bottom edge stays against the anchor.
    // Only a real element: the block menu anchors to a fixed spot (an object with a rectangle), not observable.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (anchor instanceof Element) observer?.observe(anchor);
    if (ref.current) observer?.observe(ref.current);
    return () => observer?.disconnect();
  }, [anchor, width]);

  useEffect(() => {
    // A popover opened from this one (a menu inside a filter) sits later in the page: it is not "outside",
    // and it closes first on Escape.
    const openedLater = (el: Element | null) =>
      !!el && !!ref.current && el !== ref.current && !!(ref.current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && openedLater(target.closest(".nt-pop"))) return;
      if (ref.current && !ref.current.contains(target) && !anchor?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const pops = document.querySelectorAll(".nt-pop");
      if (openedLater(pops[pops.length - 1] ?? null)) return;
      // Only this popover closes, not a dialog it sits in.
      e.preventDefault();
      onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}
      data-side={pos?.side ?? "bottom"}
      className="nt-pop fixed z-50 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
    >
      <SideContext.Provider value={pos?.side ?? "bottom"}>{children}</SideContext.Provider>
    </div>,
    document.body,
  );
}
