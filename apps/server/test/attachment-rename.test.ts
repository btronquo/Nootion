import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { renamedFilename } from "@nootion/shared";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let ws: string;
let page: string;
let file: string;

const LONG = "What_if_I_had_to_describe_the_shared_living_project_I_aspire_to.pdf";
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

const block = (name: string, id = file): ProseMirrorNode => ({
  type: "fileAttachment",
  attrs: { url: `/api/attachments/${id}`, name, size: 1234, mimeType: "application/pdf", preview: true },
});
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const names = (pageId: string) => {
  const out: string[] = [];
  const walk = (n: ProseMirrorNode) => {
    if (n.type === "fileAttachment") out.push(String(n.attrs?.name));
    n.content?.forEach(walk);
  };
  walk(readContent(app.collab, app.db, pageId));
  return out;
};
const rename = (c: Client, filename: unknown, id = file) => c.patch(`/api/attachments/${id}`, { filename });

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Habitat partagé");
  await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" });
  await boris.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "commenter" });
  file = await upload(boris, page, LONG, "application/pdf", fixture("rent.pdf"));
});

describe("renaming an attached file", () => {
  it("renames the download and the blocks that show the file under its old name", async () => {
    await writeContent(app.collab, app.db, page, doc(block(LONG), { type: "paragraph", content: [{ type: "text", text: "Notes" }] }, block("Mon titre à moi")));

    const res = await rename(alice, "  Projet d'habitat partagé  ");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ attachment: { id: file, filename: "Projet d'habitat partagé.pdf", url: `/api/attachments/${file}` }, blocks: 1 });

    // The block that followed the file's name follows it; the one given a title of its own keeps it.
    expect(names(page)).toEqual(["Projet d'habitat partagé.pdf", "Mon titre à moi"]);

    const download = await boris.get(`/api/attachments/${file}?download`);
    expect(download.headers["content-disposition"]).toBe(`attachment; filename*=UTF-8''${encodeURIComponent("Projet d'habitat partagé.pdf")}`);
    const info = (await boris.get(`/api/attachments/${file}/pdf`)).json().pdf;
    expect(info).toMatchObject({ filename: "Projet d'habitat partagé.pdf", canRename: true });
  });

  it("follows the file into the other pages that show it, where the user can edit", async () => {
    const other = await boris.createPage(ws, "Lectures");
    const hidden = await boris.createPage(ws, "Privé");
    await boris.put(`/api/pages/${other}/shares`, { userId: await alice.id(), role: "editor" });
    for (const p of [page, other, hidden]) await writeContent(app.collab, app.db, p, doc(block(LONG)));

    const res = await rename(alice, "Lieu de vie.pdf");
    expect(res.json().blocks).toBe(2);
    expect(names(page)).toEqual(["Lieu de vie.pdf"]);
    expect(names(other)).toEqual(["Lieu de vie.pdf"]);
    // Alice can't edit this one: it stays as it was.
    expect(names(hidden)).toEqual([LONG]);
  });

  it("refuses an empty name, and keeps the extension", async () => {
    for (const bad of ["", "   ", ".pdf", " .PDF ", 42]) expect((await rename(boris, bad)).statusCode).toBe(400);
    expect((await rename(boris, "Vivre ensemble.PDF")).json().attachment.filename).toBe("Vivre ensemble.pdf");
    expect((await rename(boris, "a/b\\c")).json().attachment.filename).toBe("a_b_c.pdf");
    expect((await rename(boris, "x".repeat(400))).json().attachment.filename).toBe(`${"x".repeat(251)}.pdf`);
  });

  it("is for the editors of the file's page, while the page isn't locked", async () => {
    expect((await rename(eve, "Autre")).statusCode).toBe(404);
    expect((await boris.get(`/api/attachments/${file}/pdf`)).json().pdf.canRename).toBe(true);
    expect((await eve.get(`/api/attachments/${file}/pdf`)).json().pdf.canRename).toBe(false);

    await boris.patch(`/api/pages/${page}`, { locked: true });
    expect((await rename(boris, "Autre")).statusCode).toBe(423);
    expect((await boris.get(`/api/attachments/${file}/pdf`)).json().pdf.canRename).toBe(false);
    expect((await rename(boris, "Autre", "nope")).statusCode).toBe(404);
  });
});

describe("renamedFilename", () => {
  it("cleans the name and keeps the extension of the file", () => {
    expect(renamedFilename("a.pdf", "Bail")).toBe("Bail.pdf");
    expect(renamedFilename("a.pdf", "Bail.pdf")).toBe("Bail.pdf");
    expect(renamedFilename("a.pdf", "Bail 2025.v2")).toBe("Bail 2025.v2.pdf");
    expect(renamedFilename("notes", " Notes ")).toBe("Notes");
    expect(renamedFilename("a.pdf", " \t ")).toBeNull();
    expect(renamedFilename("a.pdf", "...")).toBeNull();
  });
});
