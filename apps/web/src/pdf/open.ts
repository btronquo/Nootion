/** What opens a PDF in the full-screen viewer: the file, and the highlight to show first. */
export interface PdfOpenRequest {
  attachmentId: string;
  highlightId?: string | null;
  page?: number;
}

type Handler = (req: PdfOpenRequest) => void;
const handlers: Handler[] = [];

/** The page being read takes the requests while it is shown (see PdfViewerHost). */
export function onOpenPdf(handler: Handler): () => void {
  handlers.push(handler);
  return () => {
    const i = handlers.lastIndexOf(handler);
    if (i >= 0) handlers.splice(i, 1);
  };
}

/** Opens a PDF in the viewer of the page being read; false when there is none (the caller opens the file instead). */
export function openPdfViewer(req: PdfOpenRequest): boolean {
  const handler = handlers[handlers.length - 1];
  if (!handler) return false;
  handler(req);
  return true;
}

/** Colours of highlights, as drawn over the page (multiply, so the words stay readable). */
export const HIGHLIGHT_FILL: Record<string, string> = {
  yellow: "rgb(250 204 21 / 0.45)",
  green: "rgb(74 222 128 / 0.42)",
  blue: "rgb(96 165 250 / 0.40)",
  pink: "rgb(244 114 182 / 0.40)",
};
