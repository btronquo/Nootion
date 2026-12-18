import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PdfDocumentInfo, PdfHighlight } from "@nootion/shared";
import { eq } from "drizzle-orm";
import { readContent } from "../src/collab.js";
import { attachments, pdfHighlights } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let ws: string;
let page: string;
let file: string;

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(c: Client, pageId: string, name: string, type: string, data: Buffer) {
  const boundary = "----nootion";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await c.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

const RECTS = [
  { x: 0.1, y: 0.2, w: 0.5, h: 0.02 },
  { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
];

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Bail");
  await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "commenter" });
  await boris.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "viewer" });
  file = await upload(boris, page, "quittance.pdf", "application/pdf", fixture("rent.pdf"));
});

const pdfOf = async (c: Client) => (await c.get(`/api/attachments/${file}/pdf`)).json().pdf as PdfDocumentInfo;
const highlight = async (c: Client, body: Record<string, unknown> = {}) =>
  c.post(`/api/attachments/${file}/highlights`, { page: 1, rects: RECTS, text: "Loyer de mars", ...body });

describe("PDF highlights", () => {
  it("are added by commenters and read by everyone who can read the page", async () => {
    expect(await pdfOf(boris)).toMatchObject({
      attachmentId: file,
      pageId: page,
      filename: "quittance.pdf",
      url: `/api/attachments/${file}`,
      canAnnotate: true,
      highlights: [],
    });

    const res = await highlight(alice, { color: "green", page: 2 });
    expect(res.statusCode, res.body).toBe(200);
    const h: PdfHighlight = res.json().highlight;
    expect(h).toMatchObject({ page: 2, rects: RECTS, text: "Loyer de mars", color: "green", threadId: null, authorName: "Alice", canEdit: true });
    await highlight(boris, { page: 1 });

    // Sorted by page; a viewer reads them but can't add any.
    const seen = await pdfOf(eve);
    expect(seen.canAnnotate).toBe(false);
    expect(seen.highlights.map((x) => [x.page, x.authorName, x.canEdit])).toEqual([
      [1, "Boris", false],
      [2, "Alice", false],
    ]);
    expect((await highlight(eve)).statusCode).toBe(403);

    // Nobody outside the page, and only PDFs.
    const zoe = await inviteUser(app, boris, { name: "Zoé", email: "zoe@example.com", password: "zoe-password" });
    expect((await zoe.get(`/api/attachments/${file}/pdf`)).statusCode).toBe(404);
    expect((await highlight(zoe)).statusCode).toBe(404);
    const text = await upload(boris, page, "notes.txt", "text/plain", Buffer.from("bonjour"));
    expect((await boris.get(`/api/attachments/${text}/pdf`)).statusCode).toBe(404);
  });

  it("refuse rectangles off the page and empty words", async () => {
    expect((await highlight(boris, { rects: [{ x: 0.9, y: 0.1, w: 1.5, h: 0.1 }] })).statusCode).toBe(400);
    expect((await highlight(boris, { rects: [] })).statusCode).toBe(400);
    expect((await highlight(boris, { text: "   " })).statusCode).toBe(400);
    expect((await highlight(boris, { color: "orange" })).statusCode).toBe(400);
  });

  it("are changed and removed by their author or an editor", async () => {
    const mine = (await highlight(alice)).json().highlight as PdfHighlight;
    const boris1 = (await highlight(boris)).json().highlight as PdfHighlight;
    // Alice (commenter) can't touch Boris's; Boris (owner) can touch Alice's.
    expect((await alice.patch(`/api/pdf-highlights/${boris1.id}`, { color: "pink" })).statusCode).toBe(403);
    expect((await alice.delete(`/api/pdf-highlights/${boris1.id}`)).statusCode).toBe(403);
    expect((await alice.patch(`/api/pdf-highlights/${mine.id}`, { color: "blue" })).json().highlight.color).toBe("blue");
    expect((await boris.patch(`/api/pdf-highlights/${mine.id}`, { color: "pink" })).json().highlight.color).toBe("pink");
    expect((await eve.delete(`/api/pdf-highlights/${mine.id}`)).statusCode).toBe(403);
    expect((await boris.delete(`/api/pdf-highlights/${mine.id}`)).statusCode).toBe(200);
    expect((await pdfOf(alice)).highlights.map((h) => h.id)).toEqual([boris1.id]);
  });

  it("start a comment thread on the page, shown with the file and the page of the PDF", async () => {
    const h = (await highlight(alice, { page: 3, text: "Charges : 45 €" })).json().highlight as PdfHighlight;
    const res = await alice.post(`/api/pages/${page}/comments`, { body: "Les charges ont augmenté ?", pdfHighlight: h.id, quote: "ignored" });
    expect(res.statusCode, res.body).toBe(200);
    const thread = res.json().thread;
    expect(thread).toMatchObject({
      anchor: null,
      quote: "Charges : 45 €",
      pdf: { highlightId: h.id, attachmentId: file, filename: "quittance.pdf", page: 3 },
      comments: [{ authorName: "Alice", body: "Les charges ont augmenté ?" }],
    });
    expect((await pdfOf(boris)).highlights[0]!.threadId).toBe(thread.id);
    // Seen in the page's comments too, and only one thread per highlight.
    const threads = (await boris.get(`/api/pages/${page}/comments`)).json().threads;
    expect(threads[0].pdf.highlightId).toBe(h.id);
    expect((await boris.post(`/api/pages/${page}/comments`, { body: "Encore", pdfHighlight: h.id })).statusCode).toBe(409);

    // A highlight of another page's file isn't one of this page.
    const other = await boris.createPage(ws, "Autre");
    expect((await boris.post(`/api/pages/${other}/comments`, { body: "?", pdfHighlight: h.id })).statusCode).toBe(404);

    // Deleting the highlight keeps the discussion, without the link to the file.
    await boris.delete(`/api/pdf-highlights/${h.id}`);
    const after = (await boris.get(`/api/pages/${page}/comments`)).json().threads;
    expect(after[0]).toMatchObject({ id: thread.id, quote: "Charges : 45 €", pdf: null });
  });

  it("are quoted at the end of another page, linked back to the passage", async () => {
    const h = (await highlight(alice, { page: 2, text: "Montant total : 845 €" })).json().highlight as PdfHighlight;
    const notes = await boris.createPage(ws, "Notes");
    // Quoting takes editing the other page.
    await boris.put(`/api/pages/${notes}/shares`, { userId: await alice.id(), role: "commenter" });
    expect((await alice.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(404);
    const res = await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes });
    expect(res.statusCode, res.body).toBe(200);

    const content = readContent(app.collab, app.db, notes).content ?? [];
    const quote = content.find((n) => n.type === "blockquote");
    expect(quote?.content?.[0]?.content?.[0]?.text).toBe("Montant total : 845 €");
    const source = content[content.indexOf(quote!) + 1]!;
    const link = source.content?.find((n) => n.marks?.some((m) => m.type === "link"));
    expect(link?.text).toBe("quittance.pdf, p. 2");
    expect(link?.marks?.[0]?.attrs?.href).toBe(`/page/${page}?pdf=${file}&hl=${h.id}`);

    // Not into a locked page, nor into a database.
    await boris.patch(`/api/pages/${notes}`, { locked: true });
    expect((await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(423);
  });

  it("go with their file, and hide with its page", async () => {
    await highlight(boris);
    const count = () => app.db.select().from(pdfHighlights).all().length;
    expect(count()).toBe(1);
    // A page in the trash: its files and their highlights can't be read.
    await boris.delete(`/api/pages/${page}`);
    expect((await boris.get(`/api/attachments/${file}/pdf`)).statusCode).toBe(404);
    // The file gone, its highlights go too.
    app.db.delete(attachments).where(eq(attachments.id, file)).run();
    expect(count()).toBe(0);
  });
});

describe("PDF preview setting", () => {
  it("is on until the person turns it off", async () => {
    expect((await boris.get("/api/auth/me")).json().user.pdfPreview).toBe(true);
    const res = await boris.patch("/api/auth/me", { pdfPreview: false });
    expect(res.statusCode, res.body).toBe(200);
    expect((await boris.get("/api/auth/me")).json().user.pdfPreview).toBe(false);
  });
});

describe("attachment info", () => {
  it("tells readers of the page what a linked file is, and nobody else", async () => {
    const res = await eve.get(`/api/attachments/${file}/info`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().attachment).toMatchObject({ id: file, filename: "quittance.pdf", mimeType: "application/pdf", url: `/api/attachments/${file}` });

    const mallory = await inviteUser(app, boris, { name: "Mallory", email: "mallory@example.com", password: "mallory-password" });
    // Without access, the file is as unknown as a missing one.
    expect((await mallory.get(`/api/attachments/${file}/info`)).statusCode).toBe(404);
    expect((await boris.get("/api/attachments/00000000-0000-0000-0000-000000000000/info")).statusCode).toBe(404);
  });
});
