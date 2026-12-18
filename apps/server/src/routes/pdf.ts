import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { asc, eq, inArray } from "drizzle-orm";
import {
  atLeast,
  createPdfHighlightInput,
  isPdfFile,
  pdfHighlightPath,
  quotePdfHighlightInput,
  t,
  updatePdfHighlightInput,
  type PdfDocumentInfo,
  type PdfHighlight,
  type PdfHighlightRef,
} from "@nootion/shared";
import { attachments, pdfHighlights, users } from "../db/schema.js";
import { appendContent } from "../collab.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import type { Db } from "../db/index.js";

type HighlightRow = typeof pdfHighlights.$inferSelect;

/**
 * Highlights in attached PDFs. Reading them follows the page the file is attached to; highlighting takes the
 * "commenter" role there, like a comment. A highlight is changed or removed by its author, or by an editor of the page.
 */
export const pdfRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** The PDF and the reader's role on its page (404 for anything else, or a page they can't read). */
  function pdfOf(userId: string, attachmentId: string) {
    const file = db.select().from(attachments).where(eq(attachments.id, attachmentId)).get();
    if (!file || !isPdfFile(file.mimeType, file.filename)) throw notFound();
    const access = requirePageRole(db, userId, file.pageId, "viewer");
    return { file, ...access };
  }

  function highlightOf(userId: string, id: string) {
    const row = db.select().from(pdfHighlights).where(eq(pdfHighlights.id, id)).get();
    if (!row) throw notFound();
    return { row, ...pdfOf(userId, row.attachmentId) };
  }

  function editable(userId: string, row: HighlightRow, role: Parameters<typeof atLeast>[0]) {
    return (row.createdBy === userId && atLeast(role, "commenter")) || atLeast(role, "editor");
  }

  app.get<{ Params: { id: string } }>("/attachments/:id/pdf", async (req): Promise<{ pdf: PdfDocumentInfo }> => {
    const user = requireUser(req);
    const { file, role, page } = pdfOf(user.id, req.params.id);
    const rows = db
      .select()
      .from(pdfHighlights)
      .where(eq(pdfHighlights.attachmentId, file.id))
      .orderBy(asc(pdfHighlights.page), asc(pdfHighlights.createdAt))
      .all();
    return {
      pdf: {
        attachmentId: file.id,
        pageId: file.pageId,
        filename: file.filename,
        size: file.size,
        url: `/api/attachments/${file.id}`,
        canAnnotate: atLeast(role, "commenter"),
        canRename: atLeast(role, "editor") && !page.locked,
        highlights: toHighlights(db, rows, (row) => editable(user.id, row, role)),
      },
    };
  });

  app.post<{ Params: { id: string } }>("/attachments/:id/highlights", async (req): Promise<{ highlight: PdfHighlight }> => {
    const user = requireUser(req);
    const { file, role } = pdfOf(user.id, req.params.id);
    if (!atLeast(role, "commenter")) throw new HttpError(403, "forbidden", t("error.cannotComment"));
    const input = parseBody(createPdfHighlightInput, req.body);
    const row = db
      .insert(pdfHighlights)
      .values({ id: randomUUID(), attachmentId: file.id, page: input.page, rects: input.rects, text: input.text, color: input.color, createdBy: user.id })
      .returning()
      .get();
    return { highlight: toHighlights(db, [row], () => true)[0]! };
  });

  app.patch<{ Params: { id: string } }>("/pdf-highlights/:id", async (req): Promise<{ highlight: PdfHighlight }> => {
    const user = requireUser(req);
    const { row, role } = highlightOf(user.id, req.params.id);
    if (!editable(user.id, row, role)) throw new HttpError(403, "forbidden", t("pdf.notYours"));
    const { color } = parseBody(updatePdfHighlightInput, req.body);
    const updated = db.update(pdfHighlights).set({ color }).where(eq(pdfHighlights.id, row.id)).returning().get();
    return { highlight: toHighlights(db, [updated], () => true)[0]! };
  });

  // Its comment thread stays on the page, with the highlighted words as its quote.
  app.delete<{ Params: { id: string } }>("/pdf-highlights/:id", async (req) => {
    const user = requireUser(req);
    const { row, role } = highlightOf(user.id, req.params.id);
    if (!editable(user.id, row, role)) throw new HttpError(403, "forbidden", t("pdf.notYours"));
    db.delete(pdfHighlights).where(eq(pdfHighlights.id, row.id)).run();
    return { ok: true };
  });

  /**
   * Quotes a highlight at the end of another page: the words in a quote block, then a link back to the highlight in
   * the file. Takes reading the file and editing the other page.
   */
  app.post<{ Params: { id: string } }>("/pdf-highlights/:id/quote", async (req) => {
    const user = requireUser(req);
    const { row, file } = highlightOf(user.id, req.params.id);
    const { pageId } = parseBody(quotePdfHighlightInput, req.body);
    const { page: target } = requirePageRole(db, user.id, pageId, "editor");
    if (target.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
    assertUnlocked(target);
    await appendContent(app.collab, db, target.id, quoteBlocks(row, file));
    return { ok: true, pageId: target.id };
  });
};

/** A highlight quoted in a page: the words, then where they come from, linked to the highlight. */
export function quoteBlocks(row: Pick<HighlightRow, "id" | "attachmentId" | "page" | "text">, file: { pageId: string; filename: string }) {
  const href = pdfHighlightPath(file.pageId, row.attachmentId, row.id);
  return [
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: row.text }] }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "— " },
        { type: "text", text: t("pdf.quoteSource", { name: file.filename, page: row.page }), marks: [{ type: "link", attrs: { href } }] },
      ],
    },
  ];
}

function toHighlights(db: Db, rows: HighlightRow[], canEdit: (row: HighlightRow) => boolean): PdfHighlight[] {
  const ids = [...new Set(rows.map((r) => r.createdBy).filter((id): id is string => !!id))];
  const names = new Map(
    ids.length
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, ids))
          .all()
          .map((u) => [u.id, u.name])
      : [],
  );
  return rows.map((r) => ({
    id: r.id,
    attachmentId: r.attachmentId,
    page: r.page,
    rects: r.rects,
    text: r.text,
    color: r.color,
    threadId: r.threadId,
    authorId: r.createdBy,
    authorName: (r.createdBy && names.get(r.createdBy)) || "?",
    createdAt: r.createdAt.toISOString(),
    canEdit: canEdit(r),
  }));
}

/** The highlights that started these comment threads, for the comments panel. */
export function pdfRefsForThreads(db: Db, threadIds: string[]): Map<string, PdfHighlightRef> {
  if (!threadIds.length) return new Map();
  const rows = db
    .select({
      id: pdfHighlights.id,
      threadId: pdfHighlights.threadId,
      attachmentId: pdfHighlights.attachmentId,
      page: pdfHighlights.page,
      filename: attachments.filename,
    })
    .from(pdfHighlights)
    .innerJoin(attachments, eq(attachments.id, pdfHighlights.attachmentId))
    .where(inArray(pdfHighlights.threadId, threadIds))
    .all();
  return new Map(rows.map((r) => [r.threadId!, { highlightId: r.id, attachmentId: r.attachmentId, filename: r.filename, page: r.page }]));
}
