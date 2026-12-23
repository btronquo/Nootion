import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * Pages scroll inside <main>, which stays in place from one page to the next: the browser, which only remembers the
 * window's own scrolling, can't bring a page back where it was. Positions are kept here for each entry of the
 * history, for as long as the app stays open.
 */
const positions = new Map<string, number>();

/** A page comes back in pieces (its lines, then its images): how long its height must hold still, and the longest wait. */
const SETTLED_MS = 500;
const GIVE_UP_MS = 5000;

/** What the person does to move on the page themselves: it is then left to them. */
const TAKES_OVER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Where the page goes on arriving at a place of the history, or null to leave it as it is. */
export function arrivalScroll(arrival: {
  /** Back and forward are "POP"; following a link is "PUSH". */
  type: "POP" | "PUSH" | "REPLACE";
  /** Only the query or the hash changed. */
  samePage: boolean;
  hash: string;
  /** Only the query changed (a row opened or closed beside the page). */
  sameHash?: boolean;
  saved: number | undefined;
}): number | null {
  const { type, samePage, sameHash, hash, saved } = arrival;
  if (samePage && sameHash) return null;
  // The editor scrolls to the block or the to-do of the link by itself.
  const toBlock = /^#(block|task)-/.test(hash);
  if (type === "POP" && saved !== undefined && !toBlock) return saved;
  return samePage ? null : 0;
}

/** Going back or forward shows the page where it was left; a link opens it at the top. */
export function useScrollMemory(ref: RefObject<HTMLElement | null>) {
  const location = useLocation();
  const type = useNavigationType();
  const { key, pathname, hash } = location;
  const shown = useRef<{ pathname: string; hash: string } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const samePage = shown.current?.pathname === pathname;
    const sameHash = shown.current?.hash === hash;
    shown.current = { pathname, hash };
    const target = arrivalScroll({ type, samePage, sameHash, hash, saved: positions.get(key) });

    // While the page is being put back, its scrolling is not the person's and isn't remembered.
    let frame = 0;
    const remember = () => {
      if (!frame) positions.set(key, el.scrollTop);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const name of TAKES_OVER) window.removeEventListener(name, stop, true);
    };

    // At once: <main> scrolls smoothly by default, and the page would be seen running down from the top.
    const jump = (top: number) => el.scrollTo({ top, behavior: "instant" });
    if (target !== null) jump(target);
    if (target) {
      const start = performance.now();
      let height = el.scrollHeight;
      let since = start;
      const hold = (now: number) => {
        if (el.scrollHeight !== height) {
          height = el.scrollHeight;
          since = now;
        }
        if (Math.abs(el.scrollTop - target) > 1) jump(target);
        const reached = Math.abs(el.scrollTop - target) <= 1;
        if ((reached && now - since > SETTLED_MS) || now - start > GIVE_UP_MS) return stop();
        frame = requestAnimationFrame(hold);
      };
      frame = requestAnimationFrame(hold);
      for (const name of TAKES_OVER) window.addEventListener(name, stop, { capture: true, passive: true });
    } else remember();

    el.addEventListener("scroll", remember, { passive: true });
    return () => {
      stop();
      el.removeEventListener("scroll", remember);
    };
  }, [ref, key, pathname, hash, type]);
}
