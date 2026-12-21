import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";

/** One entry of a settings page's menu: the menu on the left and the page's cards share these ids. */
export interface NavSection {
  id: string;
  icon: LucideIcon;
  label: () => string;
}

/**
 * One section of a settings page (Administration, My account), drawn as a card so that sections don't run into each
 * other. Its element id is `prefix + id`, which is where the menu scrolls to.
 */
export function SectionCard({ id, prefix = "", children }: { id: string; prefix?: string; children: ReactNode }) {
  return (
    <div
      id={`${prefix}${id}`}
      data-nav-section={id}
      className="scroll-mt-28 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 lg:scroll-mt-16 dark:border-neutral-800 dark:bg-neutral-900/40"
    >
      {children}
    </div>
  );
}

/** Follows which section is on screen while the page scrolls. */
export function useCurrentSection(content: RefObject<HTMLDivElement | null>, first: string) {
  const [current, setCurrent] = useState(first);
  useEffect(() => {
    const scroller = content.current?.closest("main") ?? null;
    const target: HTMLElement | Window = scroller ?? window;
    const update = () => {
      const cards = [...(content.current?.querySelectorAll<HTMLElement>("[data-nav-section]") ?? [])];
      if (!cards.length) return;
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const atBottom = scroller
        ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
        : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let id = cards[0].dataset.navSection!;
      for (const c of cards) if (c.getBoundingClientRect().top - top <= 140) id = c.dataset.navSection!;
      setCurrent(atBottom ? cards[cards.length - 1].dataset.navSection! : id);
    };
    update();
    target.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      target.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [content]);
  return [current, setCurrent] as const;
}

/** What the person does to move the page themselves: from then on, the page is left where they put it. */
const TAKE_OVER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Opens the page on the section named in the address (#sso). The cards above it can grow while their data loads,
 * which would push it down: it is put back in place each time, until the person scrolls or clicks, or a few seconds pass.
 */
export function useScrollToHash(content: RefObject<HTMLDivElement | null>, hash: string, prefix = "") {
  useEffect(() => {
    const id = hash.slice(1);
    const box = content.current;
    if (!id || !box) return;
    const align = () => document.getElementById(`${prefix}${id}`)?.scrollIntoView({ block: "start" });
    align();
    const observer = new ResizeObserver(align);
    observer.observe(box);
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      for (const e of TAKE_OVER) window.removeEventListener(e, stop, true);
    };
    const timer = window.setTimeout(stop, 5000);
    for (const e of TAKE_OVER) window.addEventListener(e, stop, { capture: true, passive: true });
    return stop;
  }, [content, hash, prefix]);
}

/**
 * The menu of a settings page: on wide screens a list that stays on the left, on narrow screens a row of tabs that
 * stays at the top. Picking an entry scrolls to its card and puts its id in the address (#id); with `to`, each entry
 * is instead a link to a page of its own (Administration: /admin/sso).
 */
export function SectionNav({
  sections,
  label,
  prefix = "",
  current,
  onPick,
  to,
}: {
  sections: NavSection[];
  /** What the menu is, for screen readers. */
  label: string;
  /** Put before each id to find its card (see SectionCard). */
  prefix?: string;
  current: string;
  onPick?: (id: string) => void;
  /** Where each entry leads, when each section has a page of its own. */
  to?: (id: string) => string;
}) {
  const tabs = useRef<HTMLElement>(null);
  // Keeps the current tab visible in the row of tabs (without scrolling the page).
  useEffect(() => {
    const bar = tabs.current;
    const tab = bar?.querySelector<HTMLElement>(`[data-nav-id="${current}"]`);
    if (!bar || !tab || !bar.offsetParent) return;
    const left = tab.offsetLeft - bar.offsetLeft;
    if (left < bar.scrollLeft || left + tab.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollTo({ left: left - 20, behavior: "smooth" });
  }, [current]);
  const go = (id: string) => {
    onPick?.(id);
    document.getElementById(`${prefix}${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(history.state, "", `#${id}`);
  };
  return (
    <>
      {/* Wide screens: a menu that stays on the left. */}
      <nav aria-label={label} className="sticky top-16 hidden self-start lg:block">
        <ul className="space-y-0.5">
          {sections.map(({ id, icon: Icon, label }) => (
            <li key={id}>
              <Entry
                id={id}
                to={to}
                go={go}
                aria-current={current === id ? (to ? "page" : "true") : undefined}
                className={`flex items-center gap-2.5 rounded-md px-3 py-1.5 text-sm transition-colors ${
                  current === id
                    ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100"
                    : "text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800 dark:hover:bg-neutral-900 dark:hover:text-neutral-200"
                }`}
              >
                <Icon size={16} className="shrink-0" aria-hidden />
                {label()}
              </Entry>
            </li>
          ))}
        </ul>
      </nav>
      {/* Narrow screens: a row of tabs that stays at the top. */}
      <nav
        ref={tabs}
        aria-label={label}
        className="sticky top-[49px] z-10 -mx-5 mb-4 overflow-x-auto border-b border-neutral-200 bg-white/90 px-5 py-2 backdrop-blur sm:-mx-8 sm:px-8 lg:hidden dark:border-neutral-800 dark:bg-neutral-950/90"
      >
        <ul className="flex w-max gap-1.5">
          {sections.map(({ id, icon: Icon, label }) => (
            <li key={id}>
              <Entry
                id={id}
                to={to}
                go={go}
                aria-current={current === id ? (to ? "page" : "true") : undefined}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm whitespace-nowrap ${
                  current === id
                    ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                    : "border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-300"
                }`}
              >
                <Icon size={14} aria-hidden />
                {label()}
              </Entry>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/** One entry of the menu: a link to the section's own page (with `to`), or to its card further down the page. */
function Entry({
  id,
  to,
  go,
  ...rest
}: {
  id: string;
  to?: (id: string) => string;
  go: (id: string) => void;
  className: string;
  "aria-current"?: "page" | "true";
  children: ReactNode;
}) {
  if (to) return <Link to={to(id)} data-nav-id={id} {...rest} />;
  return (
    <a
      href={`#${id}`}
      data-nav-id={id}
      onClick={(e) => {
        e.preventDefault();
        go(id);
      }}
      {...rest}
    />
  );
}
