import { useEffect, useRef } from "react";

/** Set while the app itself steps back in the history (closing a side panel): what is open over the page then stays. */
let quiet = false;

/** Steps back without closing the windows, unlike the browser's back button. */
export function stepBack(steps: number) {
  quiet = true;
  // After the other listeners of this same event.
  window.addEventListener("popstate", () => setTimeout(() => (quiet = false)), { once: true });
  window.history.go(-steps);
}

/**
 * Back and forward close a window opened over the page: it belongs to the page being left, and would otherwise stay
 * over the next one.
 */
export function useCloseOnBack(close: () => void, enabled = true) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!enabled) return;
    const onPop = () => {
      if (!quiet) latest.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [enabled]);
}
