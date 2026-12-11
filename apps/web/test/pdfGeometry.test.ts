import { describe, expect, it } from "vitest";
import { attachmentIdFromUrl, isPdfFile, pdfHighlightPath } from "@nootion/shared";
import { cleanSelectedText, selectionToPageRects } from "../src/pdf/geometry";

const PAGE = { left: 100, top: 50, width: 600, height: 800 };

describe("PDF selections", () => {
  it("become fractions of the page, the pieces of a line joined", () => {
    const rects = selectionToPageRects(
      [
        // Two runs of the first line, a little apart, then the second line.
        { left: 160, top: 210, width: 120, height: 16 },
        { left: 284, top: 211, width: 200, height: 15 },
        { left: 160, top: 230, width: 90, height: 16 },
      ],
      PAGE,
    );
    expect(rects).toEqual([
      { x: 0.1, y: 0.2, w: 0.54, h: 0.02 },
      { x: 0.1, y: 0.225, w: 0.15, h: 0.02 },
    ]);
  });

  it("drop what is off the page, empty or inside another rectangle", () => {
    const rects = selectionToPageRects(
      [
        { left: 0, top: 0, width: 50, height: 20 }, // beside the page
        { left: 650, top: 100, width: 200, height: 20 }, // half off
        { left: 300, top: 300, width: 0, height: 20 }, // empty
        { left: 400, top: 400, width: 100, height: 20 },
        { left: 420, top: 402, width: 30, height: 10 }, // inside the one above
      ],
      PAGE,
    );
    expect(rects).toEqual([
      { x: 0.9167, y: 0.0625, w: 0.0833, h: 0.025 },
      { x: 0.5, y: 0.4375, w: 0.1667, h: 0.025 },
    ]);
  });

  it("keep the words, not the breaks and soft hyphens of the file", () => {
    expect(cleanSelectedText("  Le montant du\nloyer est révi­\nsable  ")).toBe("Le montant du loyer est révisable");
  });
});

describe("PDF files", () => {
  it("are told by their type or their name, and their address", () => {
    expect(isPdfFile("application/pdf", "x")).toBe(true);
    expect(isPdfFile("", "Bail.PDF")).toBe(true);
    expect(isPdfFile("image/png", "a.pdf")).toBe(false);
    expect(attachmentIdFromUrl("/api/attachments/3f2a-9c1e")).toBe("3f2a-9c1e");
    expect(attachmentIdFromUrl("/api/public/tok/files/3f2a")).toBeNull();
    expect(attachmentIdFromUrl("https://example.com/api/attachments/3f2a")).toBeNull();
    expect(pdfHighlightPath("p1", "f1", "h1")).toBe("/page/p1?pdf=f1&hl=h1");
  });
});
