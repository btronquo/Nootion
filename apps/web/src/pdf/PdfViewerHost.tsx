import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { onOpenPdf, type PdfOpenRequest } from "./open";
import { PdfViewer } from "./PdfViewer";

/**
 * The PDF viewer of the page being read: opened by the PDFs of the page, and by "?pdf=<file>&hl=<highlight>" (a
 * quote or a link to a highlight).
 */
export function PdfViewerHost({ pageId, onOpenThread }: { pageId: string; onOpenThread: (threadId: string) => void }) {
  const [open, setOpen] = useState<PdfOpenRequest | null>(null);
  const [search, setSearch] = useSearchParams();

  useEffect(() => onOpenPdf((req) => setOpen({ ...req })), []);

  useEffect(() => {
    const attachmentId = search.get("pdf");
    if (!attachmentId) return;
    setOpen({ attachmentId, highlightId: search.get("hl") });
    search.delete("pdf");
    search.delete("hl");
    setSearch(search, { replace: true });
  }, [search, setSearch]);

  if (!open) return null;
  return (
    <PdfViewer
      key={`${open.attachmentId}:${open.highlightId ?? ""}`}
      attachmentId={open.attachmentId}
      startHighlight={open.highlightId}
      startPage={open.page}
      currentPageId={pageId}
      onOpenThread={(threadId) => {
        setOpen(null);
        onOpenThread(threadId);
      }}
      onClose={() => setOpen(null)}
    />
  );
}
