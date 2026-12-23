import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Highlighter,
  MessageSquare,
  Minus,
  PanelRight,
  Pencil,
  Plus,
  Quote as QuoteIcon,
  Copy,
  Trash2,
  X,
} from "lucide-react";
import { PDF_HIGHLIGHT_COLORS, pdfHighlightPath, t, type CommentThread, type PdfHighlight, type PdfHighlightColor } from "@nootion/shared";
import { api } from "../lib/api";
import { leaveEditor } from "../lib/focus";
import { useClosing, Button, CancelButton, ErrorText, Modal } from "../components/ui";
import { Popover } from "../database/Popover";
import { useCloseOnBack } from "../lib/backClose";
import { PagePicker } from "../buttons/ButtonEditor";
import { Composer } from "../comments/CommentsPanel";
import { commentsKey, useComments } from "../comments/queries";
import { cleanSelectedText, selectionToPageRects } from "./geometry";
import { HIGHLIGHT_FILL } from "./open";
import { openPdf, type PDFDocumentProxy } from "./pdfjs";
import { PdfPage } from "./PdfPage";
import { usePdf, usePdfHighlights } from "./queries";
import { FileNameInput } from "./RenameFile";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

type Draft = { page: number; rects: PdfHighlight["rects"]; text: string; anchor: HTMLElement };

/**
 * An attached PDF on the whole screen: its pages to scroll through and zoom, its highlights in a list beside it.
 * Selecting words offers to highlight them, comment on them (a thread on the page the file is in) or quote them in
 * another page.
 */
export function PdfViewer({
  attachmentId,
  startHighlight,
  startPage,
  currentPageId,
  onOpenThread,
  onClose,
}: {
  attachmentId: string;
  startHighlight?: string | null;
  startPage?: number;
  /** The page being read: its comments panel shows the threads of its own files. */
  currentPageId: string;
  onOpenThread: (threadId: string) => void;
  onClose: () => void;
}) {
  const { closing, close } = useClosing(onClose);
  useCloseOnBack(close);
  const info = usePdf(attachmentId);
  const pdf = info.data;
  const edit = usePdfHighlights(attachmentId);
  const [renaming, setRenaming] = useState(false);
  const threads = useComments(pdf?.pageId ?? "", !!pdf);
  const qc = useQueryClient();

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!pdf) return;
    const opened = openPdf(pdf.url);
    let live = true;
    opened.doc.then(
      (d) => live && setDoc(d),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      opened.release();
    };
  }, [pdf?.url]); // eslint-disable-line react-hooks/exhaustive-deps

  // Width: the pages fit the space left by the list, then zoom.
  const scroller = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 900);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = Math.round(Math.min(Math.max(room - 32, 200), 860) * zoom);

  // Two fingers zoom the pages (not the page behind the viewer): they follow the fingers as a picture while the
  // fingers move, and are drawn again at the new size once they lift, with the spot between the fingers kept in place.
  const pagesBox = useRef<HTMLDivElement>(null);
  const pinch = useRef<{ dist: number; mid: Point; origin: Point; factor: number; end: Point } | null>(null);
  const anchor = useRef<{ origin: Point; factor: number; at: Point } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const box = pagesBox.current;
    if (e.touches.length !== 2 || !box) return;
    const [a, b] = [e.touches[0]!, e.touches[1]!];
    const mid = middle(a, b);
    const r = box.getBoundingClientRect();
    pinch.current = { dist: distance(a, b), mid, origin: { x: mid.x - r.left, y: mid.y - r.top }, factor: 1, end: mid };
    box.style.transformOrigin = `${mid.x - r.left}px ${mid.y - r.top}px`;
    box.style.willChange = "transform";
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = pinch.current;
    const box = pagesBox.current;
    if (!g || !box || e.touches.length < 2) return;
    const [a, b] = [e.touches[0]!, e.touches[1]!];
    // Within the zooms the buttons offer.
    g.factor = clamp(distance(a, b) / g.dist, ZOOMS[0]! / zoom, ZOOMS[ZOOMS.length - 1]! / zoom);
    g.end = middle(a, b);
    box.style.transform = `translate(${g.end.x - g.mid.x}px, ${g.end.y - g.mid.y}px) scale(${g.factor})`;
  };
  const onTouchEndPinch = (e: React.TouchEvent) => {
    const g = pinch.current;
    const box = pagesBox.current;
    if (!g || !box || e.touches.length >= 2) return;
    pinch.current = null;
    box.style.transform = "";
    box.style.transformOrigin = "";
    box.style.willChange = "";
    const next = clamp(zoom * g.factor, ZOOMS[0]!, ZOOMS[ZOOMS.length - 1]!);
    if (Math.abs(next - zoom) < 0.01) return;
    anchor.current = { origin: g.origin, factor: next / zoom, at: g.end };
    setZoom(next);
  };
  // Drawn at the new size: the spot that was between the fingers goes back under them.
  useLayoutEffect(() => {
    const a = anchor.current;
    const box = pagesBox.current;
    const s = scroller.current;
    if (!a || !box || !s) return;
    anchor.current = null;
    const r = box.getBoundingClientRect();
    // At once: the scroller scrolls smoothly otherwise.
    s.scrollTo({
      left: s.scrollLeft + r.left + a.origin.x * a.factor - a.at.x,
      top: s.scrollTop + r.top + a.origin.y * a.factor - a.at.y,
      behavior: "instant",
    });
  }, [zoom]);

  const [current, setCurrent] = useState(startPage ?? 1);
  const [active, setActive] = useState<string | null>(startHighlight ?? null);
  const [menu, setMenu] = useState<{ highlight: PdfHighlight; anchor: HTMLElement } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [commenting, setCommenting] = useState<string | null>(null);
  const [quoting, setQuoting] = useState<PdfHighlight | null>(null);
  const [error, setError] = useState<unknown>(null);
  const highlights = useMemo(() => pdf?.highlights ?? [], [pdf?.highlights]);
  const byThread = useMemo(() => new Map((threads.data ?? []).map((th) => [th.id, th])), [threads.data]);

  const goTo = useCallback((page: number, behavior: ScrollBehavior = "smooth") => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-pdf-page="${page}"]`);
    if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop - 16, behavior });
  }, []);

  const show = useCallback((h: PdfHighlight, behavior: ScrollBehavior = "smooth") => {
    setActive(h.id);
    const page = scroller.current?.querySelector<HTMLElement>(`[data-pdf-page="${h.page}"]`);
    const s = scroller.current;
    if (!page || !s) return;
    const top = Math.min(...h.rects.map((r) => r.y));
    s.scrollTo({ top: page.offsetTop + top * page.offsetHeight - s.clientHeight / 3, behavior });
  }, []);

  // Opened on a highlight (from a quote or a comment): straight to it, once the pages have their size.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !doc || !pdf) return;
    started.current = true;
    const h = startHighlight ? highlights.find((x) => x.id === startHighlight) : null;
    requestAnimationFrame(() => setTimeout(() => (h ? show(h, "auto") : startPage ? goTo(startPage, "auto") : null), 60));
  }, [doc, pdf, highlights, startHighlight, startPage, show, goTo]);

  // The page at the top of the screen.
  const onScroll = () => {
    const s = scroller.current;
    if (!s) return;
    const pages = s.querySelectorAll<HTMLElement>("[data-pdf-page]");
    const line = s.scrollTop + s.clientHeight / 3;
    let n = 1;
    for (const p of pages) if (p.offsetTop <= line) n = Number(p.dataset.pdfPage);
    setCurrent(n);
  };

  // Words picked in a page: what to do with them.
  const onPointerUp = () => {
    if (!pdf?.canAnnotate) return;
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return setDraft(null);
      const range = sel.getRangeAt(0);
      const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
      const pageEl = start?.closest<HTMLElement>("[data-pdf-page]");
      if (!pageEl || !scroller.current?.contains(pageEl)) return setDraft(null);
      const text = cleanSelectedText(sel.toString());
      const rects = selectionToPageRects([...range.getClientRects()], pageEl.getBoundingClientRect());
      if (!text || !rects.length) return setDraft(null);
      const bounds = range.getBoundingClientRect();
      // The menu sits under the words picked (a spot on the screen, not an element).
      const anchor = { getBoundingClientRect: () => bounds, contains: () => false } as unknown as HTMLElement;
      setDraft({ page: Number(pageEl.dataset.pdfPage), rects, text: text.slice(0, 5000), anchor });
    }, 0);
  };

  const create = async (color: PdfHighlightColor) => {
    if (!draft) return null;
    setError(null);
    try {
      const h = await edit.add({ page: draft.page, rects: draft.rects, text: draft.text, color });
      window.getSelection()?.removeAllRanges();
      setDraft(null);
      setActive(h.id);
      return h;
    } catch (err) {
      setError(err);
      return null;
    }
  };

  const copyQuote = async (h: PdfHighlight) => {
    if (!pdf) return;
    const href = new URL(pdfHighlightPath(pdf.pageId, pdf.attachmentId, h.id), location.origin).href;
    const source = t("pdf.quoteSource", { name: pdf.filename, page: h.page });
    const html = `<blockquote><p>${escapeHtml(h.text)}</p></blockquote><p>— <a href="${escapeHtml(href)}">${escapeHtml(source)}</a></p>`;
    const plain = `« ${h.text} »\n— ${source} (${href})`;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) }),
      ]);
    } catch {
      await navigator.clipboard?.writeText(plain).catch(() => {});
    }
  };

  // The page behind is read-only while the viewer is open: its block loses the caret, and the phone its keyboard (#111).
  useEffect(() => leaveEditor(), []);

  // Escape closes, unless a menu or a dialog is open (they close first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || quoting) return;
      if (draft) return setDraft(null);
      close();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [close, draft, quoting]);

  const pages = doc?.numPages ?? 0;
  const iconButton =
    "flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 hover:bg-neutral-200 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={pdf?.filename ?? t("pdf.title")}
      className="nt-backdrop fixed inset-0 z-[48] flex flex-col bg-neutral-100 dark:bg-neutral-950"
      data-closing={closing || undefined}
      data-pdf-viewer
      // Fingers scroll the pages; two fingers zoom them (below), never the page behind.
      style={{ touchAction: "pan-x pan-y" }}
    >
      <header className="flex items-center gap-1 border-b border-neutral-200 bg-white px-2 py-1.5 sm:gap-2 sm:px-3 dark:border-neutral-800 dark:bg-neutral-900">
        <FileText size={18} className="ml-1 shrink-0 text-red-500" />
        {renaming && pdf ? (
          <FileNameInput attachmentId={attachmentId} name={pdf.filename} onDone={() => setRenaming(false)} className="max-w-xl" />
        ) : (
          <h2 className="min-w-0 truncate text-sm font-medium" title={pdf?.filename}>
            {pdf?.filename ?? "…"}
          </h2>
        )}
        {pdf?.canRename && !renaming && (
          <button className={iconButton} onClick={() => setRenaming(true)} aria-label={t("pdf.rename")} title={t("pdf.rename")} data-pdf-rename>
            <Pencil size={15} />
          </button>
        )}
        {!renaming && <span className="flex-1" />}
        {pages > 0 && (
          <div className="flex items-center gap-0.5 text-sm text-neutral-500">
            {/* On a phone, the pages are scrolled with a finger: the arrows would leave no room for the zoom. */}
            <button
              className={`${iconButton} max-sm:hidden`}
              disabled={current <= 1}
              onClick={() => goTo(current - 1)}
              aria-label={t("pdf.previousPage")}
              title={t("pdf.previousPage")}
            >
              <ChevronUp size={16} />
            </button>
            <span className="min-w-16 text-center tabular-nums" data-pdf-current>
              {t("pdf.pageOf", { page: current, count: pages })}
            </span>
            <button
              className={`${iconButton} max-sm:hidden`}
              disabled={current >= pages}
              onClick={() => goTo(current + 1)}
              aria-label={t("pdf.nextPage")}
              title={t("pdf.nextPage")}
            >
              <ChevronDown size={16} />
            </button>
          </div>
        )}
        {/* On a phone, only the buttons: the percentage would leave no room for the name. */}
        <div className="flex items-center gap-0.5" data-pdf-zoom>
          <button
            className={iconButton}
            disabled={zoom <= ZOOMS[0]!}
            onClick={() => setZoom((z) => ZOOMS.filter((x) => x < z - 0.01).pop() ?? z)}
            aria-label={t("pdf.zoomOut")}
            title={t("pdf.zoomOut")}
          >
            <Minus size={16} />
          </button>
          <button
            className="w-12 rounded-md py-1 text-center text-xs tabular-nums text-neutral-500 hover:bg-neutral-200 max-sm:hidden dark:hover:bg-neutral-800"
            onClick={() => setZoom(1)}
            title={t("pdf.fitWidth")}
          >
            {Math.round(zoom * 100)} %
          </button>
          <button
            className={iconButton}
            disabled={zoom >= ZOOMS[ZOOMS.length - 1]!}
            onClick={() => setZoom((z) => ZOOMS.find((x) => x > z + 0.01) ?? z)}
            aria-label={t("pdf.zoomIn")}
            title={t("pdf.zoomIn")}
          >
            <Plus size={16} />
          </button>
        </div>
        {pdf && (
          <a className={iconButton} href={`${pdf.url}?download`} aria-label={t("pdf.download")} title={t("pdf.download")}>
            <Download size={16} />
          </a>
        )}
        <button
          className={iconButton}
          onClick={() => setSidebar((s) => !s)}
          aria-pressed={sidebar}
          aria-label={t("pdf.highlights")}
          title={t("pdf.highlights")}
          data-pdf-sidebar-toggle
        >
          <PanelRight size={16} />
        </button>
        <button className={iconButton} onClick={close} aria-label={t("common.close")} title={t("common.close")}>
          <X size={18} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          ref={scroller}
          className="nt-smooth-scroll relative min-h-0 flex-1 overflow-auto px-4 py-4"
          onScroll={onScroll}
          onMouseUp={onPointerUp}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={(e) => {
            onTouchEndPinch(e);
            onPointerUp();
          }}
          onTouchCancel={onTouchEndPinch}
        >
          {(failed || info.isError) && <p className="mt-20 text-center text-sm text-neutral-500">{t("pdf.cantOpen")}</p>}
          {!doc && !failed && !info.isError && <p className="mt-20 text-center text-sm text-neutral-400">{t("pdf.loading")}</p>}
          {doc && (
            <div ref={pagesBox} className="flex flex-col items-center gap-4" style={{ minWidth: width }}>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <PdfPage
                  key={n}
                  doc={doc}
                  number={n}
                  width={width}
                  highlights={highlights.filter((h) => h.page === n)}
                  activeHighlight={active}
                  onHighlight={(h, el) => {
                    setActive(h.id);
                    setMenu({ highlight: h, anchor: el });
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {sidebar && pdf && (
          <aside
            className="nt-panel-right flex w-full max-w-80 shrink-0 flex-col border-l border-neutral-200 bg-white max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:top-[49px] max-sm:z-10 dark:border-neutral-800 dark:bg-neutral-900"
            data-pdf-highlights
          >
            <h3 className="flex items-center gap-2 border-b border-neutral-200 px-4 py-2.5 text-sm font-semibold dark:border-neutral-800">
              <Highlighter size={15} className="text-neutral-500" />
              {t("pdf.highlights")}
              <span className="font-normal text-neutral-400">{highlights.length}</span>
            </h3>
            <ul className="nt-smooth-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
              {!highlights.length && (
                <li className="px-1 py-6 text-center text-sm text-neutral-500">{pdf.canAnnotate ? t("pdf.noHighlightsHelp") : t("pdf.noHighlights")}</li>
              )}
              {highlights.map((h) => (
                <HighlightItem
                  key={h.id}
                  highlight={h}
                  active={h.id === active}
                  thread={h.threadId ? (byThread.get(h.threadId) ?? null) : null}
                  canComment={pdf.canAnnotate}
                  commenting={commenting === h.id}
                  onShow={() => show(h)}
                  onMenu={(el) => setMenu({ highlight: h, anchor: el })}
                  onComment={() => setCommenting(h.id)}
                  onCancelComment={() => setCommenting(null)}
                  onSend={async (body) => {
                    const { thread } = await api<{ thread: CommentThread }>(`/pages/${pdf.pageId}/comments`, {
                      method: "POST",
                      body: { body, pdfHighlight: h.id },
                    });
                    edit.linked(h.id, thread.id);
                    setCommenting(null);
                    await qc.invalidateQueries({ queryKey: commentsKey(pdf.pageId) });
                  }}
                  onOpenThread={
                    h.threadId ? (pdf.pageId === currentPageId ? () => onOpenThread(h.threadId!) : `/page/${pdf.pageId}?comment=${h.threadId}`) : null
                  }
                />
              ))}
            </ul>
          </aside>
        )}
      </div>

      {draft && (
        <Popover anchor={draft.anchor} onClose={() => setDraft(null)} width={250}>
          <div className="flex items-center gap-1 p-1" data-pdf-selection-menu>
            {PDF_HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c}
                className="h-6 w-6 rounded-full ring-1 ring-black/10 transition hover:scale-110"
                style={{ background: HIGHLIGHT_FILL[c] }}
                onClick={() => void create(c)}
                aria-label={t("pdf.highlightIn", { color: t(`pdf.color.${c}`) })}
                title={t("pdf.highlightIn", { color: t(`pdf.color.${c}`) })}
                data-pdf-color={c}
              />
            ))}
            <span className="mx-1 h-5 w-px bg-neutral-200 dark:bg-neutral-700" />
            <button
              className="rounded p-1.5 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              onClick={async () => {
                const h = await create("yellow");
                if (h) {
                  setSidebar(true);
                  setCommenting(h.id);
                }
              }}
              title={t("pdf.comment")}
              aria-label={t("pdf.comment")}
              data-pdf-comment
            >
              <MessageSquare size={16} />
            </button>
            <button
              className="rounded p-1.5 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              onClick={async () => {
                const h = await create("yellow");
                if (h) setQuoting(h);
              }}
              title={t("pdf.quote")}
              aria-label={t("pdf.quote")}
              data-pdf-quote
            >
              <QuoteIcon size={16} />
            </button>
          </div>
          <ErrorText error={error} />
        </Popover>
      )}

      {menu && pdf && (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={240}>
          <div data-pdf-highlight-menu>
            {menu.highlight.canEdit && (
              <div className="flex items-center gap-1 px-2 py-1.5">
                {PDF_HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`h-5 w-5 rounded-full ring-1 ring-black/10 ${menu.highlight.color === c ? "ring-2 ring-neutral-500" : ""}`}
                    style={{ background: HIGHLIGHT_FILL[c] }}
                    onClick={() => {
                      void edit.recolor(menu.highlight.id, c);
                      setMenu(null);
                    }}
                    aria-label={t(`pdf.color.${c}`)}
                    title={t(`pdf.color.${c}`)}
                  />
                ))}
              </div>
            )}
            {pdf.canAnnotate && !menu.highlight.threadId && (
              <MenuItem
                icon={<MessageSquare size={15} />}
                label={t("pdf.comment")}
                onClick={() => {
                  setSidebar(true);
                  setCommenting(menu.highlight.id);
                  setMenu(null);
                }}
              />
            )}
            <MenuItem
              icon={<QuoteIcon size={15} />}
              label={t("pdf.quoteIn")}
              onClick={() => {
                setQuoting(menu.highlight);
                setMenu(null);
              }}
            />
            <MenuItem
              icon={<Copy size={15} />}
              label={t("pdf.copyQuote")}
              onClick={() => {
                void copyQuote(menu.highlight);
                setMenu(null);
              }}
            />
            {menu.highlight.canEdit && (
              <MenuItem
                icon={<Trash2 size={15} />}
                label={t("pdf.deleteHighlight")}
                danger
                onClick={() => {
                  void edit.remove(menu.highlight.id);
                  setMenu(null);
                }}
              />
            )}
          </div>
        </Popover>
      )}

      {quoting && pdf && <QuoteDialog highlight={quoting} filename={pdf.filename} onClose={() => setQuoting(null)} />}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800 ${danger ? "text-red-600" : ""}`}
      onClick={onClick}
    >
      <span className="text-neutral-500">{icon}</span>
      {label}
    </button>
  );
}

function HighlightItem({
  highlight: h,
  active,
  thread,
  canComment,
  commenting,
  onShow,
  onMenu,
  onComment,
  onCancelComment,
  onSend,
  onOpenThread,
}: {
  highlight: PdfHighlight;
  active: boolean;
  thread: CommentThread | null;
  canComment: boolean;
  commenting: boolean;
  onShow: () => void;
  onMenu: (el: HTMLElement) => void;
  onComment: () => void;
  onCancelComment: () => void;
  onSend: (body: string) => Promise<unknown>;
  /** Opens the thread in the comments: a function on this page, a path on the file's own page. */
  onOpenThread: (() => void) | string | null;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);
  const first = thread?.comments[0];
  const replies = (thread?.comments.length ?? 1) - 1;
  return (
    <li
      ref={ref}
      className={`group cursor-pointer rounded-lg border p-2.5 text-sm transition-colors ${active ? "border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-950/20" : "border-neutral-200 hover:border-neutral-300 dark:border-neutral-800"}`}
      onClick={onShow}
      data-pdf-highlight-item={h.id}
    >
      <div className="mb-1 flex items-center gap-2 text-xs text-neutral-500">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: HIGHLIGHT_FILL[h.color] }} />
        <span>{t("pdf.pageShort", { page: h.page })}</span>
        <span className="min-w-0 flex-1 truncate">· {h.authorName}</span>
        <button
          className="rounded px-1 text-neutral-400 opacity-0 group-hover:opacity-100 hover:bg-neutral-100 hover:text-neutral-700 focus:opacity-100 dark:hover:bg-neutral-800"
          onClick={(e) => {
            e.stopPropagation();
            onMenu(e.currentTarget);
          }}
          aria-label={t("pdf.actions")}
          title={t("pdf.actions")}
        >
          ⋯
        </button>
      </div>
      <p className="line-clamp-4 text-neutral-700 dark:text-neutral-300">{h.text}</p>
      {first && (
        <div className="mt-2 rounded-md bg-neutral-50 px-2 py-1.5 text-xs dark:bg-neutral-800/60" data-pdf-thread>
          <span className="font-medium">{first.authorName}</span>{" "}
          <span className="text-neutral-600 dark:text-neutral-300">{first.body.replace(/<@[A-Za-z0-9-]+>/g, "@…")}</span>
          <div className="mt-1 flex items-center gap-2 text-neutral-500">
            {replies > 0 && <span>{t("pdf.replies", { count: replies })}</span>}
            {thread?.resolvedAt && <span>{t("pdf.resolved")}</span>}
            {onOpenThread &&
              (typeof onOpenThread === "string" ? (
                <Link to={onOpenThread} className="ml-auto hover:underline" onClick={(e) => e.stopPropagation()}>
                  {t("pdf.openThread")}
                </Link>
              ) : (
                <button
                  className="ml-auto hover:underline"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenThread();
                  }}
                  data-pdf-open-thread
                >
                  {t("pdf.openThread")}
                </button>
              ))}
          </div>
        </div>
      )}
      {!h.threadId && canComment && !commenting && active && (
        <button
          className="mt-2 flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
          onClick={(e) => {
            e.stopPropagation();
            onComment();
          }}
        >
          <MessageSquare size={12} /> {t("pdf.comment")}
        </button>
      )}
      {commenting && (
        <div className="mt-2" onClick={(e) => e.stopPropagation()} data-pdf-composer>
          <Composer autoFocus placeholder={t("comments.addPlaceholder")} onCancel={onCancelComment} onSubmit={onSend} />
        </div>
      )}
    </li>
  );
}

/** Quotes a highlight at the end of a page picked by the reader. */
function QuoteDialog({ highlight, filename, onClose }: { highlight: PdfHighlight; filename: string; onClose: () => void }) {
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  return (
    <Modal title={t("pdf.quoteTitle")} onClose={onClose}>
      <blockquote className="mb-3 line-clamp-4 border-l-2 border-neutral-300 pl-3 text-sm text-neutral-600 dark:border-neutral-600 dark:text-neutral-300">
        {highlight.text}
      </blockquote>
      <p className="mb-3 text-xs text-neutral-500">— {t("pdf.quoteSource", { name: filename, page: highlight.page })}</p>
      {done ? (
        <div className="space-y-4 text-sm" data-pdf-quoted>
          <p>{t("pdf.quoted")}</p>
          <div className="flex justify-end gap-2">
            <CancelButton onClose={onClose} label={t("common.close")} />
            <Link to={`/page/${done}`} onClick={onClose} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
              {t("pdf.openQuotePage")}
            </Link>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!target) return;
            setBusy(true);
            setError(null);
            try {
              await api(`/pdf-highlights/${highlight.id}/quote`, { method: "POST", body: { pageId: target } });
              setDone(target);
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="text-sm">
            <span className="mb-1 block font-medium">{t("pdf.quoteTarget")}</span>
            <PagePicker value={target} emptyLabel={t("pdf.quoteNoTarget")} onChange={setTarget} />
          </div>
          <ErrorText error={error} />
          <div className="flex justify-end gap-2">
            <CancelButton onClose={onClose} />
            <Button type="submit" disabled={!target || busy} data-pdf-quote-submit>
              {t("pdf.quoteSubmit")}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

type Point = { x: number; y: number };

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function distance(a: React.Touch, b: React.Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function middle(a: React.Touch, b: React.Touch): Point {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}
