import { z } from "zod";

/**
 * Highlights on an attached PDF. A highlight covers words of one page of the file; its rectangles are fractions of
 * the page's width and height (0 to 1), so that they land on the same words at any zoom. A highlight may start a
 * comment thread on the page the file is attached to, and be quoted in another page.
 */
export const PDF_HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink"] as const;
export type PdfHighlightColor = (typeof PDF_HIGHLIGHT_COLORS)[number];

export interface PdfRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfHighlight {
  id: string;
  attachmentId: string;
  /** Page of the file, from 1. */
  page: number;
  rects: PdfRect[];
  /** The words highlighted. */
  text: string;
  color: PdfHighlightColor;
  /** The comment thread it started, on the page the file is attached to. */
  threadId: string | null;
  authorId: string | null;
  authorName: string;
  createdAt: string;
  /** The reader may change its colour or delete it (its author, or an editor of the page). */
  canEdit: boolean;
}

/** An attached PDF, as the viewer needs it. */
export interface PdfDocumentInfo {
  attachmentId: string;
  /** The page the file is attached to: comments on its highlights go there. */
  pageId: string;
  filename: string;
  size: number;
  url: string;
  /** The reader may highlight (commenter and up). */
  canAnnotate: boolean;
  /** The reader may rename the file (an editor of its page, unless the page is locked). */
  canRename: boolean;
  highlights: PdfHighlight[];
}

/** What a comment thread started from a highlight shows of it. */
export interface PdfHighlightRef {
  highlightId: string;
  attachmentId: string;
  filename: string;
  page: number;
}

const fraction = z.number().min(0).max(1);
const rect = z.object({ x: fraction, y: fraction, w: fraction, h: fraction });

export const createPdfHighlightInput = z.object({
  page: z.number().int().min(1).max(100_000),
  rects: z.array(rect).min(1).max(200),
  text: z.string().trim().min(1).max(5000),
  color: z.enum(PDF_HIGHLIGHT_COLORS).default("yellow"),
});
export type CreatePdfHighlightInput = z.infer<typeof createPdfHighlightInput>;

export const updatePdfHighlightInput = z.object({ color: z.enum(PDF_HIGHLIGHT_COLORS) });

export const quotePdfHighlightInput = z.object({ pageId: z.string().min(1).max(64) });

/** The id of an attached file from its address in a page ("/api/attachments/<id>"); null for anything else. */
export function attachmentIdFromUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = /^\/api\/attachments\/([A-Za-z0-9-]{1,64})(?:[?#].*)?$/.exec(url);
  return m ? m[1]! : null;
}

/**
 * The blocks that show an attached file, with the attribute that holds its address ("/api/attachments/<id>"): what
 * "Delete file" takes out of a page along with the file (`DELETE /api/attachments/:id`).
 */
export const FILE_BLOCKS: Readonly<Record<string, string>> = { image: "src", video: "src", audio: "src", fileAttachment: "url" };

/** The attached file a block shows (an image, a video, a sound, a PDF or another file); null for any other block. */
export function blockAttachmentId(node: { type: string | { name: string }; attrs?: Record<string, unknown> | null }): string | null {
  const type = typeof node.type === "string" ? node.type : node.type.name;
  const attr = Object.hasOwn(FILE_BLOCKS, type) ? FILE_BLOCKS[type] : undefined;
  return attr ? attachmentIdFromUrl(node.attrs?.[attr]) : null;
}

/** A new name for an attached file (`PATCH /api/attachments/:id`). */
export const renameAttachmentInput = z.object({ filename: z.string().max(1000) });

/**
 * The name a file takes when renamed to `wanted`: trimmed, without path separators or line breaks, at most 255
 * characters, and keeping the extension it had (".pdf"), added back when left out, so that the file still opens
 * the same way once downloaded. Null for a name that is empty or only spaces.
 */
export function renamedFilename(current: string, wanted: string): string | null {
  const name = wanted.trim().replace(/[\\/\r\n\t]/g, "_");
  const ext = /(\.[A-Za-z0-9]{1,10})$/.exec(current)?.[1] ?? "";
  const base = ext && name.toLowerCase().endsWith(ext.toLowerCase()) ? name.slice(0, -ext.length).trimEnd() : name;
  if (!base || /^\.+$/.test(base)) return null;
  return base.slice(0, 255 - ext.length).trimEnd() + ext;
}

/** Whether a file attached to a page is a PDF, from its type or, failing that, its name. */
export function isPdfFile(mimeType: unknown, name?: unknown): boolean {
  if (mimeType === "application/pdf") return true;
  return !mimeType && typeof name === "string" && /\.pdf$/i.test(name);
}

/** Where a highlight opens: the page the file is in, with the viewer on that highlight. */
export function pdfHighlightPath(pageId: string, attachmentId: string, highlightId: string): string {
  return `/page/${pageId}?pdf=${encodeURIComponent(attachmentId)}&hl=${encodeURIComponent(highlightId)}`;
}
