import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let loading: Promise<PdfJs> | null = null;

/** pdf.js, loaded the first time a PDF is shown (it is big), with its worker served by this site. */
export function loadPdfJs(): Promise<PdfJs> {
  loading ??= Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return loading;
}

// The files open in the page and in the viewer: one copy of each, read once.
const documents = new Map<string, { doc: Promise<PDFDocumentProxy>; users: number }>();

/** Opens a PDF of this server; `release` when done with it. */
export function openPdf(url: string): { doc: Promise<PDFDocumentProxy>; release: () => void } {
  let entry = documents.get(url);
  if (!entry) {
    const doc = loadPdfJs().then(
      (lib) =>
        lib.getDocument({
          url,
          withCredentials: true,
          // Fonts the file doesn't carry are drawn by the browser.
          useSystemFonts: true,
        }).promise,
    );
    entry = { doc, users: 0 };
    documents.set(url, entry);
    // A file that can't be read is tried again next time.
    doc.catch(() => documents.delete(url));
  }
  entry.users++;
  const current = entry;
  let released = false;
  return {
    doc: current.doc,
    release: () => {
      if (released) return;
      released = true;
      current.users--;
      // Kept a little, for the viewer opening right after the preview, then let go.
      setTimeout(() => {
        if (current.users > 0 || documents.get(url) !== current) return;
        documents.delete(url);
        void current.doc.then((d) => d.loadingTask.destroy()).catch(() => {});
      }, 30_000);
    },
  };
}

export type { PDFDocumentProxy };
