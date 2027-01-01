import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseViewInfo } from "@nootion/shared";
import { writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});

const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });

/** A database with a text column "Type" and rows named as given. */
async function database(c: Client, title: string, rows: [string, string][], parentId: string | null = null) {
  const d = (await c.post("/api/databases", { workspaceId: ws, parentId, title })).json().database as DatabaseData;
  const kind = (await c.post(`/api/databases/${d.id}/properties`, { name: "Type", type: "text", config: {} })).json().property;
  for (const [name, type] of rows) await c.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0]!.id]: name, [kind.id]: type } });
  return { id: d.id, firstView: d.views[0]!, kind: kind.id as string };
}

const get = async (c: Client, id: string) => {
  const res = await c.get(`/api/databases/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database as DatabaseData;
};

const addSource = async (c: Client, hostId: string, body: Record<string, unknown>) => {
  const res = await c.post(`/api/databases/${hostId}/views`, { name: "Autre", type: "table", ...body });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().view as DatabaseViewInfo;
};

describe("views of another data source", () => {
  it("shows another database among the tabs, with its own settings", async () => {
    const recipes = await database(boris, "Recettes", [["Crêpes", "Dessert"]]);
    const stock = await database(boris, "Placard", [
      ["Farine", "Sec"],
      ["Lait", "Frais"],
    ]);
    const view = await addSource(boris, recipes.id, { name: "Placard", sourceId: stock.id });
    expect(view.source).toEqual({ id: stock.id, title: "Placard", icon: null });

    let data = await get(boris, recipes.id);
    expect(data.views.map((v) => v.name)).toEqual([recipes.firstView.name, "Placard"]);
    expect(data.views[1]!.source?.id).toBe(stock.id);
    // The rows stay each database's own.
    expect(data.rows).toHaveLength(1);
    expect((await get(boris, stock.id)).views.map((v) => v.id)).toEqual([stock.firstView.id]);

    // Its settings name the other database's columns, and are changed through these tabs.
    const filters = [{ propertyId: stock.kind, operator: "is", value: "Frais" }];
    expect((await boris.patch(`/api/databases/${recipes.id}/views/${view.id}`, { config: { filters } })).statusCode).toBe(200);
    data = await get(boris, recipes.id);
    expect(data.views[1]!.config.filters).toEqual(filters);

    // The API and exports of that database find the view by its id; this database's don't use it.
    const q = await boris.post(`/api/databases/${stock.id}/query`, { viewId: view.id });
    expect(q.json().rows.map((r: { title: string }) => r.title)).toEqual(["Lait"]);
    expect((await boris.post(`/api/databases/${recipes.id}/query`, { viewId: view.id })).statusCode).toBe(404);
    const csv = await boris.get(`/api/databases/${stock.id}/export?viewId=${view.id}`);
    expect(csv.body).toContain("Lait");
    expect(csv.body).not.toContain("Farine");
    const own = await boris.get(`/api/databases/${recipes.id}/export?viewId=${view.id}`);
    expect(own.body).toContain("Crêpes");

    // Duplicated, the copy shows the same database.
    const copy = (await boris.post(`/api/databases/${recipes.id}/views`, { name: "Copie", type: "board", duplicateOf: view.id })).json().view;
    expect(copy.source?.id).toBe(stock.id);
    expect(copy.config.filters).toEqual(filters);
  });

  it("makes a new database next to this one", async () => {
    const home = await boris.createPage(ws, "Maison");
    const recipes = await database(boris, "Recettes", [], home);
    const view = await addSource(boris, recipes.id, { name: "Courses", newSource: { title: "Courses" } });
    expect(view.source?.title).toBe("Courses");
    const made = (await boris.get(`/api/pages/${view.source!.id}`)).json().page;
    expect(made).toMatchObject({ kind: "database", parentId: home, title: "Courses" });
  });

  it("keeps a view of the database's own rows, and refuses other sources it can't take", async () => {
    const recipes = await database(boris, "Recettes", []);
    const stock = await database(boris, "Placard", []);
    const view = await addSource(boris, recipes.id, { sourceId: stock.id });
    expect((await boris.delete(`/api/databases/${recipes.id}/views/${recipes.firstView.id}`)).statusCode).toBe(400);
    expect((await boris.delete(`/api/databases/${recipes.id}/views/${view.id}`)).statusCode).toBe(200);

    // A page is not a database; a database of another space is not taken.
    const page = await boris.createPage(ws, "Page");
    expect((await boris.post(`/api/databases/${recipes.id}/views`, { name: "X", sourceId: page })).statusCode).toBe(404);
    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    const elsewhere = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Ailleurs" })).json().database.id;
    expect((await boris.post(`/api/databases/${recipes.id}/views`, { name: "X", sourceId: elsewhere })).statusCode).toBe(400);
  });

  it("shows nothing of a database the reader can't open", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    const recipes = await database(boris, "Recettes", [["Crêpes", "Dessert"]]);
    const secret = await database(boris, "Secret", [["Coffre", "Privé"]]);
    const view = await addSource(boris, recipes.id, { name: "Secret", sourceId: secret.id });
    await boris.put(`/api/pages/${recipes.id}/shares`, { userId: aliceId, role: "editor" });

    let data = await get(alice, recipes.id);
    expect(data.views.map((v) => v.id)).toEqual([recipes.firstView.id]);
    expect(JSON.stringify(data)).not.toContain("Secret");
    // Nor can she change, copy or add it.
    expect((await alice.patch(`/api/databases/${recipes.id}/views/${view.id}`, { name: "Vu" })).statusCode).toBe(404);
    expect((await alice.post(`/api/databases/${recipes.id}/views`, { name: "C", duplicateOf: view.id })).statusCode).toBe(404);
    expect((await alice.post(`/api/databases/${recipes.id}/views`, { name: "C", sourceId: secret.id })).statusCode).toBe(404);

    // She still puts the tabs she sees in order: the others keep theirs.
    const board = await addSource(alice, recipes.id, { name: "Tableau" });
    expect((await alice.put(`/api/databases/${recipes.id}/views/order`, { viewIds: [board.id, recipes.firstView.id] })).statusCode).toBe(200);
    expect((await get(boris, recipes.id)).views.map((v) => v.id)).toEqual([board.id, recipes.firstView.id, view.id]);

    // Once shared with her, it shows.
    await boris.put(`/api/pages/${secret.id}/shares`, { userId: aliceId, role: "viewer" });
    data = await get(alice, recipes.id);
    expect(data.views.map((v) => v.id)).toContain(view.id);
    // A viewer of that database who edits these tabs may add one too.
    expect((await alice.post(`/api/databases/${recipes.id}/views`, { name: "Encore", sourceId: secret.id })).statusCode).toBe(200);
  });

  it("hides the tab while the other database is in the trash, and brings it back with it", async () => {
    const recipes = await database(boris, "Recettes", []);
    const stock = await database(boris, "Placard", []);
    const view = await addSource(boris, recipes.id, { sourceId: stock.id });
    const before = (await boris.get(`/api/databases/${recipes.id}`)).headers.etag;
    expect((await boris.delete(`/api/pages/${stock.id}`)).statusCode).toBe(200);
    const res = await boris.get(`/api/databases/${recipes.id}`);
    expect(res.headers.etag).not.toBe(before);
    expect((res.json().database as DatabaseData).views.map((v) => v.id)).toEqual([recipes.firstView.id]);
    expect((await boris.post(`/api/pages/${stock.id}/restore`)).statusCode).toBe(200);
    expect((await get(boris, recipes.id)).views.map((v) => v.id)).toContain(view.id);
  });

  it("publishes the tab only with the database it shows", async () => {
    const home = await boris.createPage(ws, "Maison");
    const recipes = await database(boris, "Recettes", [], home);
    const stock = await database(boris, "Placard", [], home);
    await writeContent(app.collab, app.db, home, doc({ type: "databaseBlock", attrs: { pageId: recipes.id } }));
    const view = await addSource(boris, recipes.id, { sourceId: stock.id });
    const link = (await boris.put(`/api/pages/${home}/public-link`, { includeSubpages: false })).json().link;
    const pub = new Client(app);
    const published = (await pub.get(`/api/public/${link.token}/databases/${recipes.id}`)).json().database as DatabaseData;
    expect(published.views.map((v) => v.id)).not.toContain(view.id);
    expect((await pub.get(`/api/public/${link.token}/databases/${stock.id}`)).statusCode).toBe(404);

    // Shown in the published page as well, it shows.
    await writeContent(
      app.collab,
      app.db,
      home,
      doc({ type: "databaseBlock", attrs: { pageId: recipes.id } }, { type: "databaseBlock", attrs: { pageId: stock.id } }),
    );
    const again = (await pub.get(`/api/public/${link.token}/databases/${recipes.id}`)).json().database as DatabaseData;
    expect(again.views.map((v) => v.id)).toContain(view.id);
  });

  it("copies the tab with the database", async () => {
    const recipes = await database(boris, "Recettes", []);
    const stock = await database(boris, "Placard", []);
    const view = await addSource(boris, recipes.id, { name: "Placard", sourceId: stock.id });
    const res = await boris.post(`/api/pages/${recipes.id}/duplicate`);
    expect(res.statusCode, res.body).toBe(200);
    const copyId = res.json().page.id as string;
    const copy = await get(boris, copyId);
    const tab = copy.views.find((v) => v.name === "Placard");
    expect(tab?.id).not.toBe(view.id);
    expect(tab?.source?.id).toBe(stock.id);
  });
});
