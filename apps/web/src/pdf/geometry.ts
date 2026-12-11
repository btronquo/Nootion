import type { PdfRect } from "@nootion/shared";

type Box = { left: number; top: number; width: number; height: number };

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * The rectangles of a text selection on one page of a PDF, as fractions of the page's box: clipped to the page, the
 * pieces of a same line joined, the empty ones dropped. The browser gives a rectangle per text run and sometimes one
 * for a whole line on top, so a rectangle inside another one is dropped too.
 */
export function selectionToPageRects(rects: Box[], page: Box): PdfRect[] {
  if (!page.width || !page.height) return [];
  const clipped: PdfRect[] = [];
  for (const r of rects) {
    const left = Math.max(r.left, page.left);
    const top = Math.max(r.top, page.top);
    const right = Math.min(r.left + r.width, page.left + page.width);
    const bottom = Math.min(r.top + r.height, page.top + page.height);
    if (right - left < 1 || bottom - top < 1) continue;
    clipped.push({ x: (left - page.left) / page.width, y: (top - page.top) / page.height, w: (right - left) / page.width, h: (bottom - top) / page.height });
  }
  const inside = (a: PdfRect, b: PdfRect) =>
    a !== b && a.x >= b.x - 1e-4 && a.y >= b.y - 1e-4 && a.x + a.w <= b.x + b.w + 1e-4 && a.y + a.h <= b.y + b.h + 1e-4;
  const kept = clipped.filter((r, i) => !clipped.some((o, j) => inside(r, o) && !(inside(o, r) && j > i)));

  // Pieces on the same line (mostly overlapping vertically) and touching or close are one rectangle.
  kept.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: PdfRect[] = [];
  for (const r of kept) {
    const last = lines[lines.length - 1];
    const overlap = last ? Math.min(last.y + last.h, r.y + r.h) - Math.max(last.y, r.y) : 0;
    const sameLine = last && overlap > 0.5 * Math.min(last.h, r.h);
    const gap = last ? r.x - (last.x + last.w) : 0;
    if (last && sameLine && gap < Math.max(last.h, r.h) * 1.5) {
      const x = Math.min(last.x, r.x);
      const y = Math.min(last.y, r.y);
      last.w = Math.max(last.x + last.w, r.x + r.w) - x;
      last.h = Math.max(last.y + last.h, r.y + r.h) - y;
      last.x = x;
      last.y = y;
    } else lines.push({ ...r });
  }
  return lines.map((r) => ({ x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) }));
}

/** The words of a selection on one line each, without the spaces and breaks PDFs scatter in their text. */
export function cleanSelectedText(text: string): string {
  return text
    .replace(/\u00ad\n?/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
