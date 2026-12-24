import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseProperty } from "@nootion/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});

afterEach(async () => {
  await app.close();
});

async function createDb(): Promise<DatabaseData> {
  const res = await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Livres" });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function addProp(dbId: string, name: string, type: string, config = {}): Promise<DatabaseProperty> {
  const res = await boris.post(`/api/databases/${dbId}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
const reload = async (dbId: string): Promise<DatabaseData> => (await boris.get(`/api/databases/${dbId}`)).json().database;

describe("description of a property", () => {
  it("is kept in its settings, and taken away when emptied", async () => {
    const d = await createDb();
    const notes = await addProp(d.id, "Notes", "text", { description: "  Ce que j'en ai pensé  " });
    expect(notes.config.description).toBe("Ce que j'en ai pensé");
    expect((await reload(d.id)).properties.find((p) => p.id === notes.id)!.config.description).toBe("Ce que j'en ai pensé");

    const res = await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: {} });
    expect(res.statusCode, res.body).toBe(200);
    expect((await reload(d.id)).properties.find((p) => p.id === notes.id)!.config.description).toBeUndefined();
  });

  it("refuses a description that is too long", async () => {
    const d = await createDb();
    const notes = await addProp(d.id, "Notes", "text");
    const res = await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: { description: "x".repeat(1001) } });
    expect(res.statusCode).toBe(400);
  });
});

describe("display settings of a table view", () => {
  it("keep the wrapped columns, the hidden button and the tool labels", async () => {
    const d = await createDb();
    const notes = await addProp(d.id, "Notes", "text");
    const view = d.views[0]!;
    const config = {
      columns: [
        { propertyId: notes.id, wrap: true },
        { propertyId: d.properties[1]!.id, hidden: true },
      ],
      showHiddenCount: false,
      toolLabels: false,
    };
    const res = await boris.patch(`/api/databases/${d.id}/views/${view.id}`, { config });
    expect(res.statusCode, res.body).toBe(200);
    const saved = (await reload(d.id)).views.find((v) => v.id === view.id)!.config;
    expect(saved.columns).toEqual(config.columns);
    expect(saved.showHiddenCount).toBe(false);
    expect(saved.toolLabels).toBe(false);
  });

  it("refuses a wrap that is not a yes or no", async () => {
    const d = await createDb();
    const res = await boris.patch(`/api/databases/${d.id}/views/${d.views[0]!.id}`, {
      config: { columns: [{ propertyId: d.properties[0]!.id, wrap: "oui" }] },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("copy of a property", () => {
  it("copies its settings and values, right after it", async () => {
    const d = await createDb();
    const tags = d.properties.find((p) => p.type === "multi_select")!;
    const prio = await addProp(d.id, "Priorité", "select", { options: [{ id: "h", name: "Haute", color: "red" }], description: "Urgence" });
    const row = (await boris.post(`/api/databases/${d.id}/rows`, { title: "Dune", values: { [prio.id]: "h" } })).json().row.id;
    const res = await boris.post(`/api/databases/${d.id}/properties/${prio.id}/duplicate`, { name: "Priorité (copie)" });
    expect(res.statusCode, res.body).toBe(200);
    const copy: DatabaseProperty = res.json().property;
    expect(copy).toMatchObject({ name: "Priorité (copie)", type: "select", config: prio.config, position: prio.position + 1 });
    const data = await reload(d.id);
    expect(data.rows.find((r) => r.id === row)!.values[copy.id]).toBe("h");
    // The columns after the original moved one place on.
    expect(data.properties.find((p) => p.id === tags.id)!.position).toBe(tags.position);
    expect(new Set(data.properties.map((p) => p.position)).size).toBe(data.properties.length);
  });

  it("makes a one-way copy of a two-way relation", async () => {
    const d = await createDb();
    const other = await createDb();
    const rel = (
      await boris.post(`/api/databases/${d.id}/properties`, { name: "Lien", type: "relation", config: { databaseId: other.id }, twoWay: true })
    ).json().property as DatabaseProperty;
    expect(rel.config.twinPropertyId).toBeTruthy();
    const res = await boris.post(`/api/databases/${d.id}/properties/${rel.id}/duplicate`, { name: "Lien 2" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().property.config).toMatchObject({ databaseId: other.id, twinPropertyId: null });
    expect((await reload(other.id)).properties.filter((p) => p.type === "relation")).toHaveLength(1);
  });

  it("refuses to copy the title column", async () => {
    const d = await createDb();
    const title = d.properties.find((p) => p.type === "title")!;
    expect((await boris.post(`/api/databases/${d.id}/properties/${title.id}/duplicate`, { name: "Nom 2" })).statusCode).toBe(400);
  });
});

describe("frozen columns", () => {
  it("are kept in the view's settings", async () => {
    const d = await createDb();
    const title = d.properties.find((p) => p.type === "title")!;
    const res = await boris.patch(`/api/databases/${d.id}/views/${d.views[0]!.id}`, { config: { frozenUntil: title.id } });
    expect(res.statusCode, res.body).toBe(200);
    expect((await reload(d.id)).views[0]!.config.frozenUntil).toBe(title.id);
  });
});
