import fs from "node:fs";
import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { eq, like } from "drizzle-orm";
import { countFileBlocks, renameFileBlocks, sendAttachment } from "../attachments.js";
import { fileStore, streamToTemp } from "../files.js";
import { attachments, pages } from "../db/schema.js";
import { CONTENT_FIELD, editContent, readContent } from "../collab.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { assertUnlocked, isLocked } from "../locks.js";
import { atLeast, renameAttachmentInput, renamedFilename, t } from "@nootion/shared";

export const attachmentRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const dataDir = app.config.dataDir;

  app.post<{ Params: { id: string } }>("/pages/:id/attachments", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "editor");
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    const id = randomUUID();
    const store = fileStore(dataDir);
    const tooLarge = () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: app.config.maxUploadMb }));
    const tmp = await streamToTemp(store, file.file, Infinity, tooLarge);
    if (file.file.truncated) {
      await fs.promises.rm(tmp.file, { force: true });
      throw tooLarge();
    }
    const size = await store.putFile(id, tmp.file, file.mimetype || "application/octet-stream");
    const filename = (file.filename || "file").replace(/[\\/\r\n]/g, "_").slice(0, 255);
    const row = db
      .insert(attachments)
      .values({ id, pageId: req.params.id, filename, mimeType: file.mimetype || "application/octet-stream", size, createdBy: user.id })
      .returning()
      .get();
    app.extractor.wake();
    return { attachment: { id: row.id, filename: row.filename, mimeType: row.mimeType, size: row.size, url: `/api/attachments/${row.id}` } };
  });

  app.get<{ Params: { id: string }; Querystring: { download?: string } }>("/attachments/:id", async (req, reply) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    requirePageRole(db, user.id, a.pageId, "viewer");
    return sendAttachment(reply, dataDir, a, req.query.download !== undefined, req.headers.range);
  });

  // What a link to a file is, so the app opens it the right way (PDF viewer, image viewer or download).
  app.get<{ Params: { id: string } }>("/attachments/:id/info", async (req) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    requirePageRole(db, user.id, a.pageId, "viewer");
    return { attachment: { id: a.id, filename: a.filename, mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` } };
  });

  /**
   * Renames a file (an editor of its page): the name it downloads under, and the title of the blocks that show it
   * under its old name, in every page the user can edit. A block given a title of its own keeps it. The extension
   * stays (added back when left out).
   */
  app.patch<{ Params: { id: string } }>("/attachments/:id", async (req) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    const { page } = requirePageRole(db, user.id, a.pageId, "editor");
    assertUnlocked(page);
    const filename = renamedFilename(a.filename, parseBody(renameAttachmentInput, req.body).filename);
    if (!filename) throw new HttpError(400, "invalid_filename", t("error.fileNameRequired"));
    let blocks = 0;
    if (filename !== a.filename) {
      db.update(attachments).set({ filename }).where(eq(attachments.id, a.id)).run();
      const url = `/api/attachments/${a.id}`;
      // The pages that show the file: its own, the ones whose content links to it, and the ones being edited now.
      const stored = db
        .select({ id: pages.id })
        .from(pages)
        .where(like(pages.contentJson, `%${url}%`))
        .all()
        .map((p) => p.id);
      for (const pageId of new Set([a.pageId, ...stored, ...app.collab.documents.keys()])) {
        if (!atLeast(getPageRole(db, user.id, pageId), "editor") || isLocked(db, pageId)) continue;
        if (!countFileBlocks(readContent(app.collab, db, pageId), a.id, a.filename)) continue;
        await editContent(app.collab, db, pageId, (doc) =>
          doc.transact(() => {
            blocks += renameFileBlocks(doc.getXmlFragment(CONTENT_FIELD), a.id, a.filename, filename);
          }),
        );
      }
    }
    return { attachment: { id: a.id, filename, mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` }, blocks };
  });
};
