import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { Check, Copy, FileText, Globe } from "lucide-react";
import { t } from "@nootion/shared";
import { copyText } from "../lib/browser";
import { pageIcon } from "../lib/icons";
import { usePage } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { POPOVER_MARGIN, popoverPlacement } from "../database/popoverPlacement";
import { linkTarget, typedLinkAddress, type LinkTarget } from "./linkTargets";

/** How long the mouse rests on a link before its preview shows, and lingers once it has left. */
const SHOW_DELAY_MS = 450;
const HIDE_DELAY_MS = 200;

type Shown = { link: HTMLAnchorElement; target: LinkTarget; rect: DOMRect };

/**
 * Where a link leads, under it while the mouse rests on it, as in Notion: the address of a web link, or the page (its
 * icon, title and the pages above it) of a link to a page. With a button to copy the address and, on a page that can
 * be edited, one to change the address of a text link. Mouse only: a tap on a phone opens the link.
 */
export function LinkPreview({ editor }: { editor: Editor }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cardRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    const dom = editor.view.dom;
    const later = (fn: () => void, ms: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(fn, ms);
    };
    const hide = () => {
      window.clearTimeout(timer.current);
      setShown(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons !== 0) return;
      const link = previewedLink(dom, e.target);
      if (!link) return;
      const current = shownRef.current;
      // Back on the link from its preview: it stays.
      if (current?.link === link) return void window.clearTimeout(timer.current);
      const target = linkTarget({ href: link.getAttribute("href"), pageId: link.getAttribute("data-page-link") }, location.origin);
      if (!target) return;
      // The line of a link cut over two lines that the mouse is on.
      const rect = [...link.getClientRects()].find((r) => e.clientY >= r.top && e.clientY <= r.bottom) ?? link.getBoundingClientRect();
      // From one link to another, the next one shows at once.
      if (current) {
        window.clearTimeout(timer.current);
        setShown({ link, target, rect });
      } else later(() => setShown({ link, target, rect }), SHOW_DELAY_MS);
    };
    const out = (e: PointerEvent) => {
      const link = previewedLink(dom, e.target);
      if (!link) return;
      const to = e.relatedTarget as Node | null;
      if (to && (link.contains(to) || cardRef.current?.contains(to))) return;
      later(() => setShown(null), shownRef.current ? HIDE_DELAY_MS : 0);
    };
    dom.addEventListener("pointerover", over);
    dom.addEventListener("pointerout", out);
    // Typing, clicking or scrolling puts it away.
    dom.addEventListener("keydown", hide);
    dom.addEventListener("pointerdown", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      dom.removeEventListener("pointerover", over);
      dom.removeEventListener("pointerout", out);
      dom.removeEventListener("keydown", hide);
      dom.removeEventListener("pointerdown", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
      window.clearTimeout(timer.current);
    };
  }, [editor]);

  if (!shown) return null;
  return createPortal(
    <PreviewCard
      key={shown.target.href}
      ref={cardRef}
      shown={shown}
      editable={editor.isEditable && !shown.link.hasAttribute("data-page-link")}
      onEnter={() => window.clearTimeout(timer.current)}
      onLeave={() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setShown(null), HIDE_DELAY_MS);
      }}
      onEdit={() => {
        setShown(null);
        editLink(editor, shown.link, shown.target.href);
      }}
    />,
    document.body,
  );
}

function PreviewCard({
  ref,
  shown,
  editable,
  onEnter,
  onLeave,
  onEdit,
}: {
  ref: RefObject<HTMLDivElement | null>;
  shown: Shown;
  editable: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onEdit: () => void;
}) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const { target, rect } = shown;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const placed = popoverPlacement(rect, el.offsetHeight, window.innerHeight);
    const left = Math.max(POPOVER_MARGIN, Math.min(rect.left, window.innerWidth - el.offsetWidth - POPOVER_MARGIN));
    setPos({ left, top: placed.top });
  }, [ref, rect]);

  const copy = async () => {
    if (await copyText(target.href)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    }
  };
  const btn =
    "flex h-6 items-center gap-1 rounded px-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100";
  return (
    <div
      ref={ref}
      role="tooltip"
      data-link-preview
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      style={pos ?? { left: -9999, top: -9999 }}
      className="nt-pop fixed z-50 flex max-w-[min(480px,calc(100vw-16px))] items-center gap-1 rounded-lg border border-neutral-200 bg-white py-1 pr-1 pl-2.5 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {target.kind === "page" ? (
        <PagePreview pageId={target.pageId} />
      ) : (
        <>
          <Globe size={14} className="shrink-0 text-neutral-400" />
          <span className="min-w-0 truncate pr-1 text-neutral-600 dark:text-neutral-300" title={target.label}>
            {target.label}
          </span>
        </>
      )}
      <span className="mx-0.5 h-4 w-px shrink-0 bg-neutral-200 dark:bg-neutral-700" />
      <button
        type="button"
        className={btn}
        onClick={() => void copy()}
        title={copied ? t("common.copied") : t("page.copyLink")}
        aria-label={t("page.copyLink")}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
      {editable && (
        <button type="button" className={`${btn} shrink-0`} onClick={onEdit}>
          {t("editor.linkEdit")}
        </button>
      )}
    </div>
  );
}

/** A page a link leads to: its icon and title, with the pages above it in small. */
function PagePreview({ pageId }: { pageId: string }) {
  const page = usePage(pageId);
  if (page.isError) return <span className="pr-1 text-neutral-500">🔒 {t("editor.linkPrivatePage")}</span>;
  const path = page.data?.breadcrumb.map((p) => pageTitle(p.title)).join(" / ");
  return (
    <span className="flex min-w-0 items-center gap-1.5 pr-1">
      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[14px] leading-none text-neutral-400">
        {pageIcon(page.data?.icon) ?? <FileText size={14} />}
      </span>
      <span className="min-w-0 truncate">
        <span className="font-medium text-neutral-800 dark:text-neutral-100">{page.data ? pageTitle(page.data.title) : t("common.loading")}</span>
        {path && <span className="ml-1.5 text-xs text-neutral-400">{path}</span>}
      </span>
    </span>
  );
}

/**
 * The link of the editor whose preview the mouse asks for: a text link, or a link to a page. Not files, widgets,
 * databases and the other blocks drawn by their own components, whose links are their own.
 */
function previewedLink(root: HTMLElement, target: EventTarget | null): HTMLAnchorElement | null {
  const link = (target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
  if (!link || !root.contains(link)) return null;
  if (link.hasAttribute("data-page-link")) return link.getAttribute("data-page-link") ? link : null;
  if (link.closest('[contenteditable="false"]')) return null;
  return link;
}

/** Asks for a new address for a text link; an empty one takes the link away, leaving the text. */
function editLink(editor: Editor, link: HTMLAnchorElement, current: string) {
  const typed = prompt(t("editor.linkPrompt"), current);
  if (typed === null) return;
  let pos: number;
  try {
    pos = editor.view.posAtDOM(link, 0);
  } catch {
    return;
  }
  const chain = editor.chain().focus().setTextSelection(pos).extendMarkRange("link");
  const href = typedLinkAddress(typed);
  if (href) chain.setLink({ href }).run();
  else chain.unsetLink().run();
}
