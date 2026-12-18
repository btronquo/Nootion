import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { attachments, pages, pageSnapshots } from "../src/db/schema.js";
import { fileStore } from "../src/files.js";
import { recordSnapshot } from "../src/history.js";
import { sweepUnusedAttachments, UNUSED_GRACE, unusedSince } from "../src/attachment-uses.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let ws: string;
let page: string;

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(c: Client, pageId: string, name = "rent.pdf", type = "application/pdf") {
  const boundary = "----nootion";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    fixture(name),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await c.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

const url = (id: string) => `/api/attachments/${id}`;
const pdf = (id: string): ProseMirrorNode => ({ type: "fileAttachment", attrs: { url: url(id), name: "rent.pdf", size: 1234, mimeType: "application/pdf" } });
const image = (id: string): ProseMirrorNode => ({ type: "image", attrs: { src: url(id) } });
const text = (s: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: s }] });
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const stored = (id: string) => fileStore(app.config.dataDir).size(id);
const row = (id: string) => app.db.select().from(attachments).where(eq(attachments.id, id)).get();
const remove = (c: Client, id: string, from?: string) => c.delete(`/api/attachments/${id}${from ? `?page=${from}` : ""}`);

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Logement");
  await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" });
  await boris.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "commenter" });
});

describe("deleting an attached file", () => {
  it("takes the file and the blocks that show it out of the page", async () => {
    const file = await upload(boris, page);
    const photo = await upload(boris, page, "invoice.png", "image/png");
    const column = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "column", content });
    await writeContent(
      app.collab,
      app.db,
      page,
      doc(text("Bail"), pdf(file), image(photo), { type: "columns", content: [column(pdf(file)), column(text("À droite"))] }),
    );

    const res = await remove(alice, file, page);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ deleted: true, blocks: 2, cells: 0 });

    // The column left empty keeps a blank line: a column can't be empty.
    expect(readContent(app.collab, app.db, page)).toEqual(
      doc(text("Bail"), image(photo), { type: "columns", content: [column({ type: "paragraph" }), column(text("À droite"))] }),
    );
    expect(row(file)).toBeUndefined();
    expect(await stored(file)).toBeNull();
    expect((await boris.get(url(file))).statusCode).toBe(404);
    // The other file stays.
    expect(await stored(photo)).not.toBeNull();
    const log = (await boris.get("/api/admin/audit?action=file.deleted")).json();
    expect(JSON.stringify(log)).toContain("rent.pdf");
  });

  it("is refused while another page shows the file, and changes nothing", async () => {
    const file = await upload(boris, page);
    const other = await boris.createPage(ws, "Archives");
    await writeContent(app.collab, app.db, page, doc(pdf(file)));
    await writeContent(app.collab, app.db, other, doc(text("Copie"), pdf(file)));

    const res = await remove(boris, file, page);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: "file_in_use", pages: [{ id: other, title: "Archives", trashed: false }], elsewhere: 0 });
    expect(res.json().message).toContain("Archives");
    expect(readContent(app.collab, app.db, page)).toEqual(doc(pdf(file)));
    expect(await stored(file)).not.toBeNull();

    // A page in the trash still counts: it can be restored.
    expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
    expect((await remove(boris, file, page)).json().pages).toEqual([{ id: other, title: "Archives", trashed: true }]);

    // Once that page is gone for good, the file can go.
    expect((await boris.delete(`/api/pages/${other}/permanent`)).statusCode).toBe(200);
    expect((await remove(boris, file, page)).statusCode).toBe(200);
  });

  it("names only the pages the user can see", async () => {
    const file = await upload(boris, page);
    const secret = await boris.createPage(ws, "Privé");
    await writeContent(app.collab, app.db, secret, doc(pdf(file)));
    const res = await remove(alice, file, page);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ pages: [], elsewhere: 1 });
    expect(res.json().message).not.toContain("Privé");
  });

  it("is refused while the file is a page's cover, or a link in the page's text", async () => {
    const file = await upload(boris, page, "invoice.png", "image/png");
    const other = await boris.createPage(ws, "Couverture");
    // (The app only takes a page's own files as its cover; an import or a copy may do otherwise.)
    app.db
      .update(pages)
      .set({ cover: url(file) })
      .where(eq(pages.id, other))
      .run();
    expect((await remove(boris, file, page)).json().pages).toEqual([{ id: other, title: "Couverture", trashed: false }]);

    app.db.update(pages).set({ cover: null }).where(eq(pages.id, other)).run();
    const linked = { type: "paragraph", content: [{ type: "text", text: "le scan", marks: [{ type: "link", attrs: { href: url(file) } }] }] };
    await writeContent(app.collab, app.db, page, doc(image(file), linked));
    expect((await remove(boris, file, page)).json().pages).toEqual([{ id: page, title: "Logement", trashed: false }]);
  });

  it("goes even though older versions of the page show it", async () => {
    const file = await upload(boris, page);
    await writeContent(app.collab, app.db, page, doc(pdf(file)));
    recordSnapshot(app.db, page, { content: doc(pdf(file)), force: true });
    expect((await remove(boris, file, page)).statusCode).toBe(200);
  });

  it("takes the file out of a database's file cell", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: ws, title: "Factures" })).json().database;
    const prop = (await boris.post(`/api/databases/${database.id}/properties`, { name: "Pièces", type: "file", config: {} })).json().property;
    const created = (await boris.post(`/api/databases/${database.id}/rows`, {})).json().row;
    const file = await upload(boris, created.id);
    const kept = await upload(boris, created.id, "invoice.png", "image/png");
    const set = await boris.patch(`/api/databases/${database.id}/rows/${created.id}`, {
      values: {
        [prop.id]: [
          { id: file, name: "rent.pdf" },
          { id: kept, name: "invoice.png" },
        ],
      },
    });
    expect(set.statusCode, set.body).toBe(200);

    // Another row listing it holds it back (as a copied row would).
    const other = (await boris.post(`/api/databases/${database.id}/rows`, {})).json().row;
    app.db
      .update(pages)
      .set({ props: { [prop.id]: [{ id: file, name: "rent.pdf" }] } })
      .where(eq(pages.id, other.id))
      .run();
    expect((await remove(boris, file, created.id)).json().pages).toMatchObject([{ id: other.id }]);
    app.db.update(pages).set({ props: {} }).where(eq(pages.id, other.id)).run();

    const res = await remove(boris, file, created.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ deleted: true, blocks: 0, cells: 1 });
    const props = app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, created.id)).get()!.props!;
    expect(props[prop.id]).toEqual([{ id: kept, name: "invoice.png" }]);
  });

  it("deletes a file nothing shows, without a page", async () => {
    const file = await upload(boris, page);
    expect((await remove(boris, file)).statusCode).toBe(200);
    expect(row(file)).toBeUndefined();
  });

  it("needs an editor of the file's page, and an unlocked page", async () => {
    const file = await upload(boris, page);
    await writeContent(app.collab, app.db, page, doc(pdf(file)));
    // A commenter, like someone the page isn't shared with, gets a 404 (nothing about the page is told).
    expect((await remove(eve, file, page)).statusCode).toBe(404);

    expect((await boris.patch(`/api/pages/${page}`, { locked: true })).statusCode).toBe(200);
    expect((await remove(boris, file, page)).statusCode).toBe(423);
    expect(await stored(file)).not.toBeNull();
  });
});

describe("sweeping unused files", () => {
  const later = (ms: number) => new Date(Date.now() + ms);

  it("deletes a file nothing has shown for the grace period", async () => {
    const used = await upload(boris, page);
    const dropped = await upload(boris, page, "invoice.png", "image/png");
    await writeContent(app.collab, app.db, page, doc(pdf(used)));

    // First pass: noted, not deleted (an undo can bring the block back).
    expect(await sweepUnusedAttachments(app.db, app.collab, app.config.dataDir)).toBe(0);
    expect(unusedSince(app.db, dropped)).not.toBeNull();
    expect(unusedSince(app.db, used)).toBeNull();
    expect(await sweepUnusedAttachments(app.db, app.collab, app.config.dataDir, later(UNUSED_GRACE / 2))).toBe(0);

    expect(await sweepUnusedAttachments(app.db, app.collab, app.config.dataDir, later(UNUSED_GRACE + 1000))).toBe(1);
    expect(row(dropped)).toBeUndefined();
    expect(await stored(dropped)).toBeNull();
    expect(row(used)).toBeDefined();
  });

  it("forgets a file used again, and keeps those of older versions, covers and cells", async () => {
    const back = await upload(boris, page);
    const inHistory = await upload(boris, page, "scan.pdf");
    const cover = await upload(boris, page, "invoice.png", "image/png");
    expect(await sweepUnusedAttachments(app.db, app.collab, app.config.dataDir)).toBe(0);
    expect(unusedSince(app.db, back)).not.toBeNull();

    await writeContent(app.collab, app.db, page, doc(pdf(back)));
    app.db
      .insert(pageSnapshots)
      .values({ id: crypto.randomUUID(), pageId: page, title: "Logement", content: doc(pdf(inHistory)) })
      .run();
    await boris.patch(`/api/pages/${page}`, { cover: url(cover) });

    expect(await sweepUnusedAttachments(app.db, app.collab, app.config.dataDir, later(UNUSED_GRACE * 2))).toBe(0);
    expect(unusedSince(app.db, back)).toBeNull();
    expect(row(back) && row(inHistory) && row(cover)).toBeTruthy();
  });
});
