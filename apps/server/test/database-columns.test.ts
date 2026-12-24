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
