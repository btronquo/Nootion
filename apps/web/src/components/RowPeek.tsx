import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronsRight, ExternalLink, Maximize2 } from "lucide-react";
import { atLeast, t, type PageDetail } from "@nootion/shared";
import { sendOrQueue } from "../lib/offline";
import { keys, usePage } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { usePageFontFamily } from "../lib/fonts";
import { PageGlyph } from "../lib/icons";
import { dbKey } from "../database/hooks";
import { RowProperties } from "../database/RowProperties";
import { PageEditor } from "../editor/PageEditor";
import { Backlinks } from "./Backlinks";
import { IconPicker } from "./IconPicker";
import { useClosing } from "./ui";
import { focusTitle, takeNewPage, useNameNewPages } from "../lib/newPage";
import { useTitleDraft } from "../lib/titleDraft";
import { stepBack } from "../lib/backClose";
import { PEEK_PARAM, peekDepth, stepsToClose, withoutPeek } from "../lib/peekHistory";
import { usePeekScrollMemory } from "../lib/scrollMemory";
import { useIsMobile } from "../lib/mobile";

const PARAM = PEEK_PARAM;

/** Set where rows may open beside the page (the signed-in app); elsewhere (public pages) they open as pages. */
const PeekContext = createContext(false);
export const PeekProvider = PeekContext.Provider;

/** A plain click: one that a modifier or another button doesn't turn into "open in a new tab or window". */
export function plainClick(e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * Opens a database row: beside the page, in a side panel, when the row is a page of the app ("/page/<id>"),
 * otherwise by going to it. On a phone the panel would cover the whole screen with less than the page has (no
 * favourite, no menu, no comments): the row opens as its page, and back returns to the database.
 */
export function useOpenRow() {
  const mobile = useIsMobile();
  const enabled = useContext(PeekContext) && !mobile;
  const navigate = useNavigate();
  const [, setSearch] = useSearchParams();
  const { state } = useLocation();
  return useCallback(
    (href: string) => {
      const id = enabled ? /^\/page\/([^/?#]+)$/.exec(href)?.[1] : undefined;
      if (!id) return navigate(href);
      const shown = new URLSearchParams(window.location.search).has(PARAM);
      setSearch(
        (p) => {
          const next = new URLSearchParams(p);
          next.set(PARAM, id);
          return next;
        },
        { state: { peekDepth: peekDepth(shown, state) } },
      );
    },
    [enabled, navigate, setSearch, state],
  );
}

/** The row named in the address, in a panel on the right, over the page. */
export function RowPeek() {
  const [search, setSearch] = useSearchParams();
  const { pathname, hash, state } = useLocation();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const id = search.get(PARAM);
  // On a phone, an address with a row beside the page (a link copied on a computer, a reload) opens the row as its
  // page, with the page alone behind it, so that back returns to the database as after a tap on the row.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!id) sent.current = null;
    if (!mobile || !id || sent.current === id) return;
    sent.current = id;
    navigate({ pathname, search: withoutPeek(window.location.search), hash }, { replace: true });
    navigate(`/page/${id}`);
  }, [mobile, id, pathname, hash, navigate]);
  // Keyed by the row: another row opened while one is shown slides in afresh.
  return id && !mobile ? (
    <PeekPanel
      key={id}
      id={id}
      onClose={() => {
        // Only if it is still the one shown: another row may have been opened while this one slid out.
        if (new URLSearchParams(window.location.search).get(PARAM) !== id) return;
        // Back to the page as it was before the panel, so that the back button then leaves the page.
        const steps = stepsToClose(state);
        if (steps) return stepBack(steps);
        // Opened from its address: there is no such page behind.
        setSearch(
          (p) => {
            const next = new URLSearchParams(p);
            next.delete(PARAM);
            return next;
          },
          { replace: true },
        );
      }}
    />
  ) : null;
}

function PeekPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { closing, close } = useClosing(onClose, 200);
  const page = usePage(id);
  const ref = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  usePeekScrollMemory(scroller, id);

  useEffect(() => {
    // Escape closes, unless a menu, a popover or a dialog takes it first.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector(".nt-pop, [role='dialog'], .tippy-box")) return;
      close();
    };
    // A click on the page beside closes it, as long as it isn't in a menu or a dialog over everything,
    // or on a row being opened (that one takes its place).
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !target.isConnected || ref.current?.contains(target)) return;
      if (target.closest(".nt-pop, [role='dialog'], .tippy-box, [data-row-open], [data-peek-keep]")) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [close]);

  const data = page.data;
  return (
    <aside
      ref={ref}
      aria-label={data ? pageTitle(data.title) : t("common.loading")}
      className="nt-panel-right fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-neutral-200 bg-white shadow-2xl md:w-[min(720px,55vw)] dark:border-neutral-800 dark:bg-neutral-900"
      data-closing={closing || undefined}
      data-row-peek
    >
      <header className="flex items-center gap-1 px-3 py-2 text-neutral-500">
        <button
          type="button"
          onClick={close}
          title={t("database.closePeek")}
          aria-label={t("database.closePeek")}
          className="rounded p-1 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          data-peek-close
        >
          <ChevronsRight size={18} />
        </button>
        <Link
          to={`/page/${id}`}
          title={t("database.openFull")}
          aria-label={t("database.openFull")}
          className="rounded p-1 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          data-peek-full
        >
          <Maximize2 size={16} />
        </Link>
        <a
          href={`/page/${id}`}
          target="_blank"
          rel="noopener"
          title={t("page.openNewTab")}
          aria-label={t("page.openNewTab")}
          className="rounded p-1 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        >
          <ExternalLink size={16} />
        </a>
        {data && data.breadcrumb.length > 0 && (
          <span className="ml-2 flex min-w-0 items-center gap-1 truncate text-sm">
            <PageGlyph icon={data.breadcrumb[data.breadcrumb.length - 1]!.icon} kind="database" generic={false} />
            <span className="truncate">{pageTitle(data.breadcrumb[data.breadcrumb.length - 1]!.title)}</span>
          </span>
        )}
      </header>
      {/* Has no page header to stay under, though it opens inside the content that has one. */}
      <div ref={scroller} className="nt-smooth-scroll min-h-0 flex-1 overflow-y-auto [--page-header-h:0px]">
        {page.isLoading ? (
          <div className="nt-skeleton space-y-3 px-10 pt-10" role="status" aria-label={t("common.loading")}>
            <div className="nt-skeleton-bar h-8 w-2/3 rounded" />
            <div className="nt-skeleton-bar h-4 w-1/2 rounded" />
            <div className="nt-skeleton-bar h-4 w-1/3 rounded" />
          </div>
        ) : data ? (
          <PeekContent page={data} />
        ) : (
          <div className="px-10 pt-10 text-neutral-500">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t("page.notFound")}</h2>
            <p className="mt-2 text-sm">{t("page.notFoundHelp")}</p>
          </div>
        )}
      </div>
    </aside>
  );
}

/** The row itself, as on its page: icon, title, properties, then its content. */
function PeekContent({ page }: { page: PageDetail }) {
  const qc = useQueryClient();
  const canEdit = atLeast(page.role, "editor") && !page.locked;
  // Follows the title when it changes elsewhere too (the table beside, someone else).
  const [title, onTitleChange] = useTitleDraft(page.title, (value) => save({ title: value }));
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const fontFamily = usePageFontFamily(page.font);

  useEffect(() => {
    const el = titleRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [title]);
  // A row just added opens ready to be named, as a page does.
  const nameNewPages = useNameNewPages().enabled;
  useEffect(() => {
    if (takeNewPage(page.id) && nameNewPages && canEdit) focusTitle(titleRef.current);
    // Only when the row opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  async function save(patch: { title?: string; icon?: string | null }) {
    await sendOrQueue(`/pages/${page.id}`, patch);
    qc.setQueryData(keys.page(page.id), (old: PageDetail | undefined) => (old ? { ...old, ...patch } : old));
    await qc.invalidateQueries({ queryKey: ["pages"] });
    if (page.parentId) await qc.invalidateQueries({ queryKey: dbKey(page.parentId) });
  }

  return (
    <div className="px-6 pb-24 pt-6 sm:px-12" style={{ fontFamily }} data-page-font={page.font ?? "default"}>
      <IconPicker icon={page.icon} editable={canEdit} onChange={(icon) => save({ icon })} />
      <textarea
        ref={titleRef}
        rows={1}
        value={title}
        readOnly={!canEdit}
        onChange={(e) => onTitleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            bodyRef.current?.querySelector<HTMLElement>(".nootion-content")?.focus();
          }
        }}
        placeholder={t("common.untitled")}
        aria-label={t("page.titleLabel")}
        className="w-full resize-none overflow-hidden bg-transparent text-3xl font-bold outline-none placeholder:text-neutral-300 dark:placeholder:text-neutral-600"
      />
      {page.kind === "row" && page.parentId && <RowProperties databaseId={page.parentId} rowId={page.id} locked={page.locked} display={page.propertiesDisplay} />}
      <div ref={bodyRef} className="mt-4">
        <PageEditor page={page} canEdit={canEdit} />
      </div>
      <Backlinks pageId={page.id} />
    </div>
  );
}
