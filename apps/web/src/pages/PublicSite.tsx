import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { t, type PageSummary, type PublicSiteSearchResult, type PublicSiteView } from "@nootion/shared";
import { api } from "../lib/api";
import { pageTitle, type TreeNode } from "../lib/tree";
import { PageGlyph, pageIcon } from "../lib/icons";
import { publicPath } from "../lib/site";
import { accentVariables } from "../lib/themeColors";
import { MobileBar, SidebarLayout } from "../components/SidebarLayout";
import { Snippet } from "../components/SearchDialog";
import { PublicTree } from "./PublicPage";

/** The pages of a site in reading order: each page, then its subpages. */
export function readingOrder(tree: TreeNode[]): PageSummary[] {
  const out: PageSummary[] = [];
  const walk = (nodes: TreeNode[]) =>
    nodes.forEach((n) => {
      out.push(n.page);
      walk(n.children);
    });
  walk(tree);
  return out;
}

/** The pages from the site's first page down to this one; empty when it is not in the tree (a database row). */
export function pathTo(tree: TreeNode[], id: string | undefined): PageSummary[] {
  if (!id) return [];
  for (const n of tree) {
    if (n.page.id === id) return [n.page];
    const below = pathTo(n.children, id);
    if (below.length) return [n.page, ...below];
  }
  return [];
}

const ACCENT_STYLE = "nt-site-accent";

/** The site's colour over the interface's blue, while the site is shown. */
function useSiteAccent(accent: string | null) {
  useEffect(() => {
    if (!accent) return;
    const style = document.createElement("style");
    style.id = ACCENT_STYLE;
    const vars = Object.entries(accentVariables(accent))
      .map(([k, v]) => `${k}:${v};`)
      .join("");
    style.textContent = `:root:not([data-printing]){${vars}}`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [accent]);
}

/**
 * A public link published as a mini-site: the site's name (and the server's logo) above a search box and its pages,
 * a trail of the pages above the one shown, and the previous and next pages at the bottom.
 */
export function SiteLayout({
  site,
  token,
  tree,
  root,
  currentId,
  pageTitle: shownTitle,
  children,
}: {
  site: PublicSiteView;
  token: string;
  tree: TreeNode[];
  root: PageSummary;
  currentId: string | undefined;
  pageTitle: string | null;
  children: ReactNode;
}) {
  useSiteAccent(site.accent);
  useEffect(() => {
    document.title = shownTitle && currentId !== root.id ? `${shownTitle} · ${site.title}` : site.title;
  }, [shownTitle, currentId, root.id, site.title]);

  const order = useMemo(() => readingOrder(tree), [tree]);
  const index = order.findIndex((p) => p.id === currentId);
  const previous = index > 0 ? order[index - 1] : null;
  const next = index >= 0 && index < order.length - 1 ? order[index + 1] : null;
  const trail = pathTo(tree, currentId);

  const home = publicPath(token);
  const logo = site.brand.logoUrl ? (
    <img src={site.brand.logoUrl} alt="" className="size-6 shrink-0 rounded object-contain" />
  ) : root.icon ? (
    <span className="w-6 shrink-0 text-center text-lg leading-none">{pageIcon(root.icon)}</span>
  ) : null;

  return (
    <SidebarLayout
      sidebar={
        <div className="flex min-h-0 flex-1 flex-col" data-site-sidebar>
          <Link to={home} className="flex items-center gap-2 px-4 pt-4 pb-3 font-semibold" data-site-title>
            {logo}
            <span className="truncate">{site.title}</span>
          </Link>
          <SiteSearch token={token} />
          <div className="flex-1 overflow-y-auto p-2" data-site-nav>
            <PublicTree nodes={tree} token={token} currentId={currentId} rootId={root.id} />
          </div>
        </div>
      }
    >
      <MobileBar>
        <Link to={home} className="truncate text-sm font-medium md:hidden">
          {site.title}
        </Link>
      </MobileBar>
      {trail.length > 1 && (
        <nav aria-label={t("site.trail")} className="mx-auto max-w-3xl px-5 pt-4 text-sm text-neutral-500 sm:px-12" data-site-trail>
          <ol className="flex flex-wrap items-center gap-1">
            {trail.map((p, i) => (
              <li key={p.id} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight size={14} className="shrink-0 opacity-60" />}
                {i < trail.length - 1 ? (
                  <Link
                    to={publicPath(token, p.id === root.id ? null : p.id)}
                    className="truncate hover:text-neutral-800 hover:underline dark:hover:text-neutral-200"
                  >
                    {pageTitle(p.title)}
                  </Link>
                ) : (
                  <span className="truncate text-neutral-700 dark:text-neutral-300">{pageTitle(p.title)}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {children}
      {(previous || next) && (
        <nav aria-label={t("site.pager")} className="mx-auto grid max-w-3xl grid-cols-2 gap-3 px-5 pb-10 sm:px-12" data-site-pager>
          {previous ? <PagerLink token={token} page={previous} rootId={root.id} direction="previous" /> : <span />}
          {next && <PagerLink token={token} page={next} rootId={root.id} direction="next" />}
        </nav>
      )}
      <footer className="pb-8 text-center text-xs text-neutral-400">{t("public.footer")}</footer>
    </SidebarLayout>
  );
}

function PagerLink({ token, page, rootId, direction }: { token: string; page: PageSummary; rootId: string; direction: "previous" | "next" }) {
  const isNext = direction === "next";
  return (
    <Link
      to={publicPath(token, page.id === rootId ? null : page.id)}
      className={`group flex flex-col gap-0.5 rounded-lg border border-neutral-200 px-4 py-3 text-sm transition-colors hover:border-blue-500 dark:border-neutral-800 dark:hover:border-blue-400 ${isNext ? "col-start-2 items-end text-right" : ""}`}
      data-site-pager-link={direction}
    >
      <span className="flex items-center gap-1 text-xs text-neutral-500">
        {!isNext && <ChevronLeft size={14} />}
        {isNext ? t("site.next") : t("site.previous")}
        {isNext && <ChevronRight size={14} />}
      </span>
      <span className="flex max-w-full items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400">
        <PageGlyph icon={page.icon} kind={page.kind} />
        <span className="truncate">{pageTitle(page.title)}</span>
      </span>
    </Link>
  );
}

/** The site's search box: titles and text of its pages, as one types. "/" or Ctrl+K goes to it. */
function SiteSearch({ token }: { token: string }) {
  const [query, setQuery] = useState("");
  const [words, setWords] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => setWords(query.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const search = useQuery({
    queryKey: ["public", token, "search", words],
    queryFn: async () => (await api<{ results: PublicSiteSearchResult[] }>(`/public/${token}/search?q=${encodeURIComponent(words)}`)).results,
    enabled: !!words,
    placeholderData: (previous) => previous,
  });
  const results = words ? (search.data ?? []) : [];
  useEffect(() => setActive(0), [words]);

  const open = (r: PublicSiteSearchResult) => {
    setQuery("");
    setWords("");
    input.current?.blur();
    void navigate(publicPath(token, r.id));
  };

  return (
    <div className="px-3 pb-1" data-site-search>
      <div className="flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-2 py-1 focus-within:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900">
        <Search size={15} className="shrink-0 text-neutral-400" />
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              open(results[active]);
            }
          }}
          placeholder={t("site.searchPlaceholder")}
          aria-label={t("site.search")}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            title={t("site.clear")}
            className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {words && (
        <ul className="mt-2 max-h-[60vh] space-y-0.5 overflow-y-auto" role="listbox" data-site-search-results>
          {results.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onClick={() => open(r)}
                onMouseEnter={() => setActive(i)}
                className={`block w-full rounded px-2 py-1.5 text-left text-sm ${i === active ? "bg-neutral-200/80 dark:bg-neutral-800" : ""}`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <PageGlyph icon={r.icon} kind={r.kind as PageSummary["kind"]} />
                  <span className="truncate">{pageTitle(r.title)}</span>
                </span>
                {r.snippet && (
                  <span className="mt-0.5 line-clamp-2 block text-xs text-neutral-500">
                    <Snippet text={r.snippet} />
                  </span>
                )}
              </button>
            </li>
          ))}
          {!search.isFetching && !results.length && <li className="px-2 py-1.5 text-sm text-neutral-500">{t("site.noResults")}</li>}
        </ul>
      )}
    </div>
  );
}
