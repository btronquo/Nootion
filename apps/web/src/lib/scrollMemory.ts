import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { getTabs } from "./tabs";

/**
 * Pages scroll inside <main>, which stays in place from one page to the next: the browser, which only remembers the
 * window's own scrolling, can't bring a page back where it was. Positions are kept here for each entry of the
 * history; they last as long as the browser's tab or the app's window, reloads included.
 */
type Place = { path: string; top: number };
const HISTORY_KEY = "nootion-scroll";
/** The last entries visited are kept. */
const MAX_ENTRIES = 200;

/** Where each tab of the tab bar was, on this device: tabs come back when the app is opened again. */
const TABS_KEY = "nootion-tab-scroll";

/** What scrolls on its own: the page, or the row opened beside it, whose places are kept under the same ids, marked. */
type Part = "" | " peek";
const PARTS: Part[] = ["", " peek"];

/** Reads places written by `write`, dropping what doesn't look like one. */
export function parsePlaces(json: string | null): Map<string, Place> {
  try {
    const saved: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(saved)) return new Map();
    return new Map(
      saved
        .filter((e): e is [string, string, number] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string" && Number.isFinite(e[2]))
        .map(([id, path, top]) => [id, { path, top }]),
    );
  } catch {
    return new Map();
  }
}

export const formatPlaces = (places: Map<string, Place>) => JSON.stringify([...places].map(([id, p]) => [id, p.path, Math.round(p.top)]));

function read(storage: "sessionStorage" | "localStorage", key: string) {
  try {
    return parsePlaces(window[storage].getItem(key));
  } catch {
    // Storage refused, or no window (tests).
    return new Map<string, Place>();
  }
}

const positions = read("sessionStorage", HISTORY_KEY);
const tabPlaces = read("localStorage", TABS_KEY);
/** The tab on screen, and the entry of the history it shows. */
let shownTab: { id: string; key: string } | null = null;

let writing: number | undefined;
function write() {
  window.clearTimeout(writing);
  writing = undefined;
  try {
    sessionStorage.setItem(HISTORY_KEY, formatPlaces(new Map([...positions].slice(-MAX_ENTRIES))));
    const open = new Set(getTabs().tabs.map((tab) => tab.id));
    for (const id of tabPlaces.keys()) if (!open.has(id.split(" ")[0]!)) tabPlaces.delete(id);
    if (tabPlaces.size) localStorage.setItem(TABS_KEY, formatPlaces(tabPlaces));
    else localStorage.removeItem(TABS_KEY);
  } catch {
    // Private browsing: kept until the next reload only.
  }
}

function keep(key: string, part: Part, path: string, top: number) {
  // Put last: the oldest entries go first.
  positions.delete(key + part);
  positions.set(key + part, { path, top });
  if (shownTab?.key === key) tabPlaces.set(shownTab.id + part, { path, top });
  writing ??= window.setTimeout(write, 300);
}

/** The tab bar tells which tab shows the page on screen, once the page is there. */
export function tabShows(id: string, path: string, key: string) {
  shownTab = { id, key };
  tabPlaces.set(id, { path, top: 0 });
  for (const part of PARTS) {
    const place = positions.get(key + part);
    if (place) tabPlaces.set(id + part, { ...place });
  }
  writing ??= window.setTimeout(write, 300);
}

/** Given to `navigate` when a tab is chosen, so that its page opens where the tab was, not at the top as a link does. */
export const fromTab = (id: string) => ({ scrollTab: id });

/** The position kept, if it is one of that same page. */
const topAt = (place: Place | undefined, path: string) => (place?.path === path ? place.top : undefined);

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
  /** Where the tab just chosen was, in the tab bar. */
  tab?: number;
}): number | null {
  const { type, samePage, sameHash, hash, saved, tab } = arrival;
  if (type !== "POP" && tab !== undefined) return tab;
  if (samePage && sameHash) return null;
  // The editor scrolls to the block or the to-do of the link by itself.
  const toBlock = /^#(block|task)-/.test(hash);
  if (type === "POP" && saved !== undefined && !toBlock) return saved;
  return samePage ? null : 0;
}

/**
 * Puts what scrolls at `target` (null leaves it where it is), then tells each position the person scrolls to. Returns
 * what stops it.
 */
function follow(el: HTMLElement, target: number | null, moved: (top: number) => void) {
  // While the page is being put back, its scrolling is not the person's and isn't remembered.
  let frame = 0;
  const remember = () => {
    if (!frame) moved(el.scrollTop);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const name of TAKES_OVER) window.removeEventListener(name, stop, true);
  };

  // At once: it scrolls smoothly by default, and the page would be seen running down from the top.
  const jump = (top: number) => el.scrollTo({ top, behavior: "instant" });
  if (target !== null) jump(target);
  if (target) {
    moved(target);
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
  window.addEventListener("pagehide", write);
  return () => {
    window.removeEventListener("pagehide", write);
    stop();
    el.removeEventListener("scroll", remember);
  };
}

/** The tab chosen to come here, if one was. */
const chosenTab = (state: unknown) => (state as { scrollTab?: string } | null)?.scrollTab;

/** Going back or forward, reloading or choosing a tab shows the page where it was left; a link opens it at the top. */
export function useScrollMemory(ref: RefObject<HTMLElement | null>) {
  const location = useLocation();
  const type = useNavigationType();
  const { key, pathname, search, hash } = location;
  const path = pathname + search;
  const tabId = chosenTab(location.state);
  const shown = useRef<{ pathname: string; hash: string } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const samePage = shown.current?.pathname === pathname;
    const sameHash = shown.current?.hash === hash;
    shown.current = { pathname, hash };
    const target = arrivalScroll({
      type,
      samePage,
      sameHash,
      hash,
      saved: topAt(positions.get(key), path),
      tab: tabId ? topAt(tabPlaces.get(tabId), path) : undefined,
    });
    return follow(el, target, (top) => keep(key, "", path, top));
  }, [ref, key, path, pathname, hash, type, tabId]);
}

/**
 * The same for the side panel, which scrolls on its own over the page: the row `id` comes back where it was left. The
 * panel must be mounted anew for each row.
 */
export function usePeekScrollMemory(ref: RefObject<HTMLElement | null>, id: string) {
  const location = useLocation();
  const type = useNavigationType();
  const { key } = location;
  const tabId = chosenTab(location.state);
  /** The entry of the history the panel was last seen at: another one, and the row was already on screen. */
  const shown = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const samePage = shown.current !== null && shown.current !== key;
    shown.current = key;
    const target = arrivalScroll({
      type,
      samePage,
      sameHash: true,
      hash: "",
      saved: topAt(positions.get(`${key} peek`), id),
      tab: tabId ? topAt(tabPlaces.get(`${tabId} peek`), id) : undefined,
    });
    return follow(el, target, (top) => keep(key, " peek", id, top));
  }, [ref, id, key, type, tabId]);
}
