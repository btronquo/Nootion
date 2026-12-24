import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { BUILTIN_TEMPLATES, LOCALES, parseTemplateFile, templateFileName, templateFileSchema, type GalleryTemplate, type TemplateFile } from "@nootion/shared";
import { databaseProperties, databaseViews, pages } from "../src/db/schema.js";
import { builtinTemplate } from "../src/gallery-builtins.js";
import { BUILTIN_TEXT } from "../src/gallery-builtins-text.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

afterEach(async () => {
  await app.close();
});

const list = async (c: Client) => (await c.get("/api/gallery")).json() as { enabled: boolean; templates: GalleryTemplate[] };
const page = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get()!;
const children = (id: string) => app.db.select().from(pages).where(eq(pages.parentId, id)).all();

/** Sends a template file as a form, like the browser does. */
async function upload(c: Client, url: string, file: unknown, fields: Record<string, string> = {}) {
  const boundary = "----nootion";
  const parts = Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  const body = Buffer.concat([
    Buffer.from(parts.join("")),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="t.nootion-template.json"\r\nContent-Type: application/json\r\n\r\n`),
    Buffer.from(typeof file === "string" ? file : JSON.stringify(file)),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return c.request("POST", url, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
}

/** A template page with a subpage and a database of two rows, one of them a row template. */
async function makeTemplate(c: Client) {
  const ws = await c.personalWorkspace();
  const root = await c.createPage(ws, "Projet type");
  await c.patch(`/api/pages/${root}`, { template: true, icon: "🚀" });
  const sub = await c.createPage(ws, "Notes", root);
  const d = (await c.post("/api/databases", { workspaceId: ws, parentId: root, title: "Tâches" })).json().database;
  const owner = (await c.post(`/api/databases/${d.id}/properties`, { name: "Responsable", type: "person" })).json().property;
  const row = (await c.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "Écrire le plan", [owner.id]: [await c.id()] } })).json().row;
  app.db
    .update(pages)
    .set({
      contentJson: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: sub, title: "Notes" } }] },
          { type: "databaseBlock", attrs: { pageId: d.id } },
        ],
      },
    })
    .where(eq(pages.id, root))
    .run();
  return { ws, root, sub, database: d.id as string, title: d.properties[0].id as string, owner: owner.id as string, row: row.id as string };
}

describe("ready-made templates", () => {
  it("are valid template files in every language, with the same keys", () => {
    for (const locale of LOCALES) {
      expect(Object.keys(BUILTIN_TEXT[locale]).sort()).toEqual(Object.keys(BUILTIN_TEXT.en).sort());
      for (const key of BUILTIN_TEMPLATES) {
        const file = builtinTemplate(key, locale);
        const parsed = templateFileSchema.safeParse(JSON.parse(JSON.stringify(file)));
        expect(parsed.success, `${key} (${locale}): ${parsed.error?.message}`).toBe(true);
      }
    }
  });

  it("are listed in the reader's language, and can be turned off", async () => {
    let gallery = await list(boris);
    expect(gallery.enabled).toBe(true);
    const builtins = gallery.templates.filter((t) => t.source === "builtin");
    expect(builtins.map((t) => t.id)).toEqual(BUILTIN_TEMPLATES.map((k) => `builtin:${k}`));
    expect(builtins.find((t) => t.id === "builtin:project")).toMatchObject({ name: "Suivi de projet", category: "work" });
    expect(builtins.find((t) => t.id === "builtin:crm")!.contents.map((c) => c.title)).toEqual(["Contacts", "Affaires"]);

    await boris.put("/api/admin/settings", { builtinTemplates: false });
    gallery = await list(alice);
    expect(gallery.templates.some((t) => t.source === "builtin")).toBe(false);
    const ws = await alice.personalWorkspace();
    expect((await alice.post("/api/gallery/use", { id: "builtin:crm", workspaceId: ws })).statusCode).toBe(404);
  });

  it("make a new page with their databases, views and rows", async () => {
    const ws = await alice.personalWorkspace();
    const res = await alice.post("/api/gallery/use", { id: "builtin:crm", workspaceId: ws });
    expect(res.statusCode, res.body).toBe(200);
    const root = page(res.json().pageId);
    expect(root).toMatchObject({ title: "CRM", workspaceId: ws, parentId: null, template: false, icon: "🤝" });
    const dbs = children(root.id).filter((p) => p.kind === "database");
    expect(dbs.map((d) => d.title).sort()).toEqual(["Affaires", "Contacts"]);
    const deals = dbs.find((d) => d.title === "Affaires")!;
    const contacts = dbs.find((d) => d.title === "Contacts")!;
    // The relation points to the new Contacts, and the rows to its rows.
    const relation = app.db
      .select()
      .from(databaseProperties)
      .where(eq(databaseProperties.databaseId, deals.id))
      .all()
      .find((p) => p.type === "relation")!;
    expect((relation.config as { databaseId: string }).databaseId).toBe(contacts.id);
    const contactRows = children(contacts.id).map((r) => r.id);
    for (const r of children(deals.id)) expect(contactRows).toContain(((r.props as Record<string, string[]>)[relation.id] ?? [])[0]);
    expect(
      app.db
        .select()
        .from(databaseViews)
        .where(eq(databaseViews.databaseId, deals.id))
        .all()
        .map((v) => v.type),
    ).toEqual(["board", "table", "calendar"]);
    // The page shows the new databases.
    const blocks = JSON.stringify(root.contentJson);
    expect(blocks).toContain(deals.id);
    expect(blocks).toContain(contacts.id);
    // The database works as any other.
    const data = (await alice.get(`/api/databases/${deals.id}`)).json().database;
    expect(data.rows.length).toBe(2);
  });

  it("fill an empty page, keeping its title", async () => {
    const ws = await alice.personalWorkspace();
    const target = await alice.createPage(ws, "Mon budget");
    const res = await alice.post("/api/gallery/use", { id: "builtin:budget", pageId: target });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().pageId).toBe(target);
    expect(page(target)).toMatchObject({ title: "Mon budget", icon: "💰" });
    expect(children(target).map((c) => c.title)).toEqual(["Opérations"]);
    expect(JSON.stringify(page(target).contentJson)).toContain('"chart"');
    // The default row template comes with the meeting notes.
    const meeting = await alice.createPage(ws, "");
    await alice.post("/api/gallery/use", { id: "builtin:meeting", pageId: meeting });
    const db = children(meeting).find((c) => c.kind === "database")!;
    const tpl = children(db.id).find((r) => r.template)!;
    expect(page(db.id).defaultTemplateId).toBe(tpl.id);
  });

  it("need the right to write where they go", async () => {
    const borisWs = await boris.personalWorkspace();
    expect((await alice.post("/api/gallery/use", { id: "builtin:wiki", workspaceId: borisWs })).statusCode).toBe(404);
    const borisPage = await boris.createPage(borisWs, "À moi");
    expect((await alice.post("/api/gallery/use", { id: "builtin:wiki", pageId: borisPage })).statusCode).toBe(404);
    expect((await new Client(app).get("/api/gallery")).statusCode).toBe(401);
  });
});

describe("template files", () => {
  it("export a template page with its subpages, database and rows, without people", async () => {
    const t = await makeTemplate(boris);
    const res = await boris.get(`/api/gallery/${t.root}/file`);
    expect(res.statusCode, res.body).toBe(200);
    const file = parseTemplateFile(res.body)!;
    expect(file).not.toBeNull();
    expect(file).toMatchObject({ format: "nootion-template", version: 1, name: "Projet type", icon: "🚀", root: t.root });
    expect(file.pages.map((p) => p.title).sort()).toEqual(["Notes", "Projet type", "Tâches", "Écrire le plan"]);
    const row = file.pages.find((p) => p.id === t.row)!;
    expect(row.props).not.toHaveProperty(t.owner);
    expect(row.title).toBe("Écrire le plan");
    expect(file.pages.find((p) => p.id === t.root)!.template).toBe(false);
  });

  it("are imported into a space as a template page, with new ids everywhere", async () => {
    const t = await makeTemplate(boris);
    const file = (await boris.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile;
    const ws = await alice.personalWorkspace();
    const res = await upload(alice, "/api/gallery/import", file, { workspaceId: ws });
    expect(res.statusCode, res.body).toBe(200);
    const imported = page(res.json().page.id);
    expect(imported).toMatchObject({ title: "Projet type", template: true, workspaceId: ws, parentId: null });
    expect(imported.id).not.toBe(t.root);
    const sub = children(imported.id).find((p) => p.kind === "page")!;
    const db = children(imported.id).find((p) => p.kind === "database")!;
    expect(sub.id).not.toBe(t.sub);
    // Links inside the copy follow it.
    const json = JSON.stringify(imported.contentJson);
    expect(json).toContain(sub.id);
    expect(json).toContain(db.id);
    expect(json).not.toContain(t.sub);
    // Offered in Alice's templates, and usable as any template page.
    expect((await alice.get("/api/pages/templates")).json().pages.map((p: { id: string }) => p.id)).toContain(imported.id);
    const target = await alice.createPage(ws, "");
    expect((await alice.post("/api/gallery/use", { id: imported.id, pageId: target })).statusCode).toBe(200);
    expect(
      children(target)
        .map((c) => c.title)
        .sort(),
    ).toEqual(["Notes", "Tâches"]);
  });

  it("turn away files that aren't template files, or that break the tree", async () => {
    const ws = await alice.personalWorkspace();
    const bad = async (file: unknown) => (await upload(alice, "/api/gallery/import", file, { workspaceId: ws })).statusCode;
    expect(await bad("not json")).toBe(400);
    expect(await bad({ format: "nootion-theme", version: 1 })).toBe(400);
    const good = builtinTemplate("project", "fr");
    expect(await bad({ ...good, version: 2 })).toBe(400);
    // A page whose parent isn't in the file.
    expect(await bad({ ...good, pages: [...good.pages, { ...good.pages[1]!, id: crypto.randomUUID(), parentId: crypto.randomUUID() }] })).toBe(400);
    // A row outside a database.
    expect(await bad({ ...good, pages: [...good.pages, { ...good.pages[0]!, id: crypto.randomUUID(), parentId: good.root, kind: "row" }] })).toBe(400);
    // Ids must be UUIDs: they are replaced everywhere in the file.
    expect(await bad({ ...good, root: "x", pages: good.pages.map((p) => (p.id === good.root ? { ...p, id: "x" } : p)) })).toBe(400);
    // A space where Alice can't write.
    expect((await upload(alice, "/api/gallery/import", good, { workspaceId: await boris.personalWorkspace() })).statusCode).toBe(404);
    expect(await bad(good)).toBe(200);
  });

  it("have a plain file name", () => {
    expect(templateFileName("Suivi de projet : équipe/2026")).toBe("Suivi de projet equipe 2026.nootion-template.json");
    expect(templateFileName("…")).toBe("template.nootion-template.json");
  });
});

describe("templates of the whole server", () => {
  it("are shared by administrators from a template page, and offered to everyone", async () => {
    const t = await makeTemplate(boris);
    expect((await alice.post("/api/admin/gallery/publish", { pageId: t.root })).statusCode).toBe(403);
    const res = await boris.post("/api/admin/gallery/publish", { pageId: t.root, description: "Pour démarrer un projet" });
    expect(res.statusCode, res.body).toBe(200);
    const shared = res.json().template as GalleryTemplate;
    expect(shared).toMatchObject({ source: "server", name: "Projet type", description: "Pour démarrer un projet", sourcePageId: t.root });
    expect(shared.contents.map((c) => c.title)).toEqual(["Notes", "Tâches"]);

    // Alice can't read Boris's page, but finds the copy and uses it.
    const forAlice = (await list(alice)).templates.find((x) => x.id === shared.id)!;
    expect(forAlice.sourcePageId).toBeNull();
    const ws = await alice.personalWorkspace();
    const used = await alice.post("/api/gallery/use", { id: shared.id, workspaceId: ws });
    expect(used.statusCode, used.body).toBe(200);
    expect(
      children(used.json().pageId)
        .map((c) => c.title)
        .sort(),
    ).toEqual(["Notes", "Tâches"]);

    // Shared again: the same copy, updated.
    await boris.patch(`/api/pages/${t.root}`, { title: "Projet modèle" });
    const again = (await boris.post("/api/admin/gallery/publish", { pageId: t.root })).json().template;
    expect(again).toMatchObject({ id: shared.id, name: "Projet modèle", description: "Pour démarrer un projet" });
    expect((await boris.get(`/api/gallery/shared/${t.root}`)).json().template.id).toBe(shared.id);
    expect((await boris.get("/api/admin/gallery")).json().templates).toHaveLength(1);
  });

  it("leave out a synced block from elsewhere that an editor of the template can't read", async () => {
    const ws = await boris.personalWorkspace();
    const secret = await boris.createPage(ws, "Compta privée");
    const id = (
      await boris.post(`/api/pages/${secret}/synced-blocks`, { content: [{ type: "paragraph", content: [{ type: "text", text: "IBAN secret" }] }] })
    ).json().id;
    const root = await boris.createPage(ws, "Modèle partagé");
    await boris.patch(`/api/pages/${root}`, { template: true });
    await boris.put(`/api/pages/${root}/shares`, { userId: await alice.id(), role: "editor" });
    const content = { type: "doc", content: [{ type: "syncedBlock", attrs: { sourceId: id } }] };
    expect((await alice.put(`/api/pages/${root}/content`, { content })).statusCode).toBe(200);
    const res = await boris.post("/api/admin/gallery/publish", { pageId: root });
    expect(res.statusCode, res.body).toBe(200);
    const file = (await boris.get(`/api/gallery/${res.json().template.id}/file`)).body;
    expect(file).not.toContain("IBAN");
  });

  it("only come from template pages", async () => {
    const ws = await boris.personalWorkspace();
    const plain = await boris.createPage(ws, "Pas un modèle");
    expect((await boris.post("/api/admin/gallery/publish", { pageId: plain })).statusCode).toBe(400);
  });

  it("are imported from files, renamed and removed by administrators", async () => {
    const file = builtinTemplate("reading", "en");
    expect((await upload(alice, "/api/admin/gallery/import", file)).statusCode).toBe(403);
    const res = await upload(boris, "/api/admin/gallery/import", file);
    expect(res.statusCode, res.body).toBe(200);
    const id = res.json().template.id as string;
    expect(res.json().template).toMatchObject({ name: "Reading list", sourcePageId: null });

    expect((await boris.patch(`/api/admin/gallery/${id}`, { name: "Lectures", description: "Club de lecture" })).json().template).toMatchObject({
      name: "Lectures",
      description: "Club de lecture",
    });
    // The file downloaded from the gallery carries the new name.
    expect((await alice.get(`/api/gallery/${id}/file`)).json()).toMatchObject({ name: "Lectures", description: "Club de lecture" });

    expect((await alice.request("DELETE", `/api/admin/gallery/${id}`)).statusCode).toBe(403);
    expect((await boris.delete(`/api/admin/gallery/${id}`)).statusCode).toBe(200);
    expect((await list(alice)).templates.some((x) => x.id === id)).toBe(false);
  });

  it("go away with the gallery, while the templates of the spaces stay", async () => {
    const t = await makeTemplate(boris);
    const shared = (await boris.post("/api/admin/gallery/publish", { pageId: t.root })).json().template;
    await boris.put("/api/admin/settings", { templateGallery: false });
    const gallery = await list(boris);
    expect(gallery.enabled).toBe(false);
    expect(gallery.templates.map((x) => x.source)).toEqual(["space"]);
    const ws = await boris.personalWorkspace();
    expect((await boris.post("/api/gallery/use", { id: shared.id, workspaceId: ws })).statusCode).toBe(403);
    expect((await boris.post("/api/gallery/use", { id: "builtin:wiki", workspaceId: ws })).statusCode).toBe(403);
    expect((await boris.post("/api/gallery/use", { id: t.root, workspaceId: ws })).statusCode).toBe(200);
  });
});
