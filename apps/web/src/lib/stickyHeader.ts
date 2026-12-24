import { useEffect, useState, type RefObject } from "react";

/**
 * A page's header stays at the top of the content while it scrolls. This keeps its height on the scrolling
 * area, as `--page-header-h` (for what sticks below it) and as its scroll padding (so that a jump to a heading
 * does not end under it), and tells whether the content has scrolled, to draw the line under the header.
 */
export function useStickyHeader(ref: RefObject<HTMLElement | null>) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const header = ref.current;
    const scroller = header?.closest("main");
    if (!header || !scroller) return;
    const onScroll = () => setScrolled(scroller.scrollTop > 0);
    const measure = () => {
      const height = `${header.offsetHeight}px`;
      scroller.style.setProperty("--page-header-h", height);
      scroller.style.scrollPaddingTop = height;
    };
    onScroll();
    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    resize?.observe(header);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      resize?.disconnect();
      scroller.style.removeProperty("--page-header-h");
      scroller.style.scrollPaddingTop = "";
    };
  }, [ref]);
  return scrolled;
}

/**
 * Margins for the editor's own scrolling (ProseMirror's scrollThreshold and scrollMargin), which knows nothing of
 * the header: the caret is kept below it. Read on each scroll, as the header's height can change.
 */
export function belowPageHeader(gap: number) {
  return {
    get top() {
      return gap + (parseFloat(document.querySelector("main")?.style.getPropertyValue("--page-header-h") ?? "") || 0);
    },
    right: gap,
    bottom: gap,
    left: gap,
  };
}
