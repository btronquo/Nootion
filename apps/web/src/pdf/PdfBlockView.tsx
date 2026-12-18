import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ChevronLeft, ChevronRight, Download, EyeOff, Eye, FileText, Highlighter, Maximize2, Pencil } from "lucide-react";
import { attachmentIdFromUrl, isPdfFile, isPlayableAudio, t } from "@nootion/shared";
import { AudioPlayer } from "../editor/AudioBlockView";
import { useSession } from "../lib/session";
import { formatSize } from "../editor/nodes";
import { openPdf, type PDFDocumentProxy } from "./pdfjs";
import { openPdfViewer } from "./open";
import { PdfPage } from "./PdfPage";
import { usePdf } from "./queries";
import { FileNameInput } from "./RenameFile";

/**
 * A file block. A PDF of this server shows its pages in the page, one at a time, with its highlights; clicking
 * opens it on the whole screen to read, highlight and comment. A sound plays in a player. Other files (and PDFs for those who turned the
 * preview off) stay a link to download.
 */
export function FileBlockView({ node, editor, selected, updateAttributes }: NodeViewProps) {
  const { user } = useSession();
  const { url, name, size, mimeType, preview } = node.attrs as { url: string | null; name: string; size: number; mimeType: string; preview: boolean };
  const attachmentId = attachmentIdFromUrl(url);
  const pdf = !!attachmentId && isPdfFile(mimeType, name) && user?.pdfPreview !== false;

  // A sound added before audio blocks existed (or by a plugin) plays where it is.
  if (!pdf && attachmentId && isPlayableAudio(mimeType, name)) {
    return (
      <NodeViewWrapper as="div" contentEditable={false} data-file="">
        <AudioPlayer src={url!} name={name} size={size} selected={selected} />
      </NodeViewWrapper>
    );
  }
  if (!pdf) {
    const href = typeof url === "string" && /^(\/api\/(attachments|public)\/|https?:\/\/)/i.test(url) ? `${url}?download` : undefined;
    return (
      <NodeViewWrapper as="div" contentEditable={false}>
        <a data-file="" className="file-attachment" href={href} target="_blank" rel="noopener">
          📎 {name} · {formatSize(size)}
        </a>
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="div" contentEditable={false} data-file="" data-pdf-block>
      <PdfPreview
        attachmentId={attachmentId}
        url={url!}
        name={name}
        size={size}
        open={preview !== false}
        selected={selected}
        onToggle={editor.isEditable ? () => updateAttributes({ preview: preview === false }) : undefined}
        onRenamed={editor.isEditable ? (filename) => updateAttributes({ name: filename }) : undefined}
      />
    </NodeViewWrapper>
  );
}

function PdfPreview({
  attachmentId,
  url,
  name,
  size,
  open,
  selected,
  onToggle,
  onRenamed,
}: {
  attachmentId: string;
  url: string;
  name: string;
  size: number;
  open: boolean;
  selected: boolean;
  onToggle?: () => void;
  /** The file was renamed from this block, which takes its new name (absent when the page can't be edited). */
  onRenamed?: (filename: string) => void;
}) {
  const info = usePdf(attachmentId);
  const [renaming, setRenaming] = useState(false);
  const canRename = !!onRenamed && !!info.data?.canRename;
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!open) return;
    const opened = openPdf(url);
    let live = true;
    opened.doc.then(
      (d) => live && setDoc(d),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      opened.release();
    };
  }, [url, open]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.min(el.clientWidth - 24, 600));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const pages = doc?.numPages ?? 0;
  const highlights = info.data?.highlights ?? [];
  const show = (extra: { page?: number; highlightId?: string } = {}) => {
    // Without a viewer (a page shown elsewhere), the browser opens the file.
    if (!openPdfViewer({ attachmentId, page: extra.page ?? page, highlightId: extra.highlightId })) window.open(url, "_blank", "noopener");
  };
  const iconButton =
    "flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 disabled:opacity-40 dark:hover:bg-neutral-700 dark:hover:text-neutral-100";

  return (
    <div
      className={`my-2 overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 ${selected ? "ring-2 ring-blue-400" : ""}`}
      data-pdf-preview={attachmentId}
    >
      <div className="flex items-center gap-2 px-3 py-2 text-sm">
        <FileText size={18} className="shrink-0 text-red-500" />
        {renaming && onRenamed ? (
          <FileNameInput attachmentId={attachmentId} name={info.data?.filename ?? name} onRenamed={onRenamed} onDone={() => setRenaming(false)} />
        ) : (
          <button className="min-w-0 truncate text-left font-medium hover:underline" onClick={() => show()} title={t("pdf.open")}>
            {name}
          </button>
        )}
        {canRename && !renaming && (
          <button className={iconButton} onClick={() => setRenaming(true)} title={t("pdf.rename")} aria-label={t("pdf.rename")} data-pdf-rename>
            <Pencil size={14} />
          </button>
        )}
        <span className={`shrink-0 text-xs text-neutral-500 ${renaming ? "hidden sm:inline" : ""}`}>
          {formatSize(size)}
          {pages > 0 && <> · {t("pdf.pages", { count: pages })}</>}
        </span>
        {highlights.length > 0 && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-neutral-500" title={t("pdf.highlights")} data-pdf-highlight-count>
            · <Highlighter size={12} /> {highlights.length}
          </span>
        )}
        {!renaming && <span className="flex-1" />}
        {onToggle && (
          <button
            className={iconButton}
            onClick={onToggle}
            title={open ? t("pdf.hidePreview") : t("pdf.showPreview")}
            aria-label={open ? t("pdf.hidePreview") : t("pdf.showPreview")}
          >
            {open ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
        <a className={iconButton} href={`${url}?download`} title={t("pdf.download")} aria-label={t("pdf.download")}>
          <Download size={15} />
        </a>
        <button className={iconButton} onClick={() => show()} title={t("pdf.open")} aria-label={t("pdf.open")} data-pdf-open>
          <Maximize2 size={15} />
        </button>
      </div>
      {open && (
        <div ref={box} className="border-t border-neutral-200 bg-neutral-100 px-3 pt-3 pb-2 dark:border-neutral-800 dark:bg-neutral-950/40">
          {failed && <p className="py-8 text-center text-sm text-neutral-500">{t("pdf.cantOpen")}</p>}
          {!doc && !failed && (
            <div
              className="mx-auto animate-pulse rounded bg-neutral-200 dark:bg-neutral-800"
              style={{ width: width || "100%", height: (width || 400) * 0.6 }}
            />
          )}
          {doc && width > 0 && (
            <>
              <div className="cursor-zoom-in" onClick={() => show()} title={t("pdf.open")}>
                <PdfPage doc={doc} number={Math.min(page, pages)} width={width} text={false} eager highlights={highlights.filter((h) => h.page === page)} />
              </div>
              {pages > 1 && (
                <div className="mt-2 flex items-center justify-center gap-2 text-xs text-neutral-500">
                  <button
                    className={iconButton}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    aria-label={t("pdf.previousPage")}
                    title={t("pdf.previousPage")}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="tabular-nums" data-pdf-preview-page>
                    {t("pdf.pageOf", { page, count: pages })}
                  </span>
                  <button
                    className={iconButton}
                    disabled={page >= pages}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label={t("pdf.nextPage")}
                    title={t("pdf.nextPage")}
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
