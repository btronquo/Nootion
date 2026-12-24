import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { isEmptyCell, propertiesDisplayOf, splitRowProperties, type DatabaseData, type DatabaseProperty } from "@nootion/shared";
import { workspaceMembers, workspaces } from "../src/db/schema.js";
import { applyChanges, changesSince, type SyncChange } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin, asDesktopApp } from "./helpers.js";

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

async function createDb(c: Client, workspaceId?: string): Promise<DatabaseData> {
  const res = await c.post("/api/databases", { workspaceId: workspaceId ?? (await c.personalWorkspace()), parentId: null, title: "Abonnements" });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function addProp(c: Client, dbId: string, name: string, type: string, config = {}): Promise<DatabaseProperty> {
  const res = await c.post(`/api/databases/${dbId}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
async function addRow(c: Client, dbId: string, values: Record<string, unknown> = {}): Promise<string> {
  const res = await c.post(`/api/databases/${dbId}/rows`, { values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id;
}

describe("visibility of a property on the pages of rows", () => {
  it("is kept in the property's settings, for every row of the database", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes", "text");
    const res = await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: { pageVisibility: "hideEmpty" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().property.config.pageVisibility).toBe("hideEmpty");
    const row = await addRow(boris, d.id);
    const data = (await boris.get(`/api/databases/${d.id}/rows/${row}`)).json();
    expect(data.properties.find((p: DatabaseProperty) => p.id === notes.id).config.pageVisibility).toBe("hideEmpty");
  });

  it("refuses an unknown visibility", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes", "text");
    expect((await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: { pageVisibility: "sometimes" } })).statusCode).toBe(400);
  });

  it("splits the properties between those listed and those under “N more properties”", () => {
    const prop = (id: string, type: string, pageVisibility?: "always" | "hideEmpty" | "hide") => ({ id, type, config: pageVisibility ? { pageVisibility } : {} });
    const props = [prop("a", "text"), prop("b", "text", "hideEmpty"), prop("c", "text", "hideEmpty"), prop("d", "number", "hide"), prop("e", "button", "hideEmpty")];
    const { shown, more } = splitRowProperties(props, { a: "", b: "rempli", c: "  ", d: 4 });
    expect(shown.map((p) => p.id)).toEqual(["a", "b", "e"]);
    expect(more.map((p) => p.id)).toEqual(["c", "d"]);
  });

  it("counts as empty what shows nothing", () => {
    for (const v of [null, undefined, "", "  ", [], false, {}]) expect(isEmptyCell(v)).toBe(true);
    for (const v of [0, "x", ["o"], true, { start: "2026-12-15" }]) expect(isEmptyCell(v)).toBe(false);
  });
});

describe("how the properties of a page show", () => {
  it("follows the page's choice, else the reader's, else lists them", () => {
    expect(propertiesDisplayOf("hidden", "collapsed")).toBe("hidden");
    expect(propertiesDisplayOf(null, "collapsed")).toBe("collapsed");
    expect(propertiesDisplayOf(null, undefined)).toBe("shown");
  });

  it("is a personal setting, listed by default", async () => {
    expect((await alice.get("/api/auth/me")).json().user.pageProperties).toBe("shown");
    const res = await alice.patch("/api/auth/me", { pageProperties: "collapsed" });
    expect(res.statusCode, res.body).toBe(200);
    expect((await alice.get("/api/auth/me")).json().user.pageProperties).toBe("collapsed");
    expect((await boris.get("/api/auth/me")).json().user.pageProperties).toBe("shown");
    expect((await alice.patch("/api/auth/me", { pageProperties: "sometimes" })).statusCode).toBe(400);
  });

  it("can be chosen by a row's page for everyone, and back to each reader's choice", async () => {
    const d = await createDb(boris);
    const row = await addRow(boris, d.id);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBeNull();
    expect((await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("hidden");
    expect((await boris.patch(`/api/pages/${row}`, { propertiesDisplay: null })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBeNull();
  });

  it("is only for the pages of rows", async () => {
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    const res = await boris.patch(`/api/pages/${page}`, { propertiesDisplay: "hidden" });
    expect(res.statusCode).toBe(400);
    expect(res.json().code ?? res.json().error).toBeDefined();
  });

  it("is shown on public pages", async () => {
    const d = await createDb(boris);
    const row = await addRow(boris, d.id);
    await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "collapsed" });
    const link = await boris.put(`/api/pages/${d.id}/public-link`, {});
    expect(link.statusCode, link.body).toBe(200);
    const token = link.json().link.token;
    const res = await new Client(app).get(`/api/public/${token}/pages/${row}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().page.propertiesDisplay).toBe("collapsed");
  });

  it("travels with the desktop sync like the other fields of a page", async () => {
    const local = await makeApp();
    const onLocal = await setupAdmin(local);
    const shared = (await boris.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const me = await onLocal.id();
    local.db.insert(workspaces).values({ id: shared, name: "Famille", kind: "shared", createdBy: me }).run();
    local.db.insert(workspaceMembers).values({ workspaceId: shared, userId: me, role: "owner" }).run();
    const d = await createDb(boris, shared);
    const row = await addRow(boris, d.id);
    await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "collapsed" });

    // The sync routes, called as the desktop app does.
    asDesktopApp(boris);
    const res = await boris.get(`/api/sync/${shared}/changes?since=0&peer=local-peer-0001`);
    await applyChanges(local.db, local.collab, shared, "server", (res.json() as { changes: SyncChange[] }).changes);
    expect((await onLocal.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("collapsed");

    await onLocal.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" });
    const mine = changesSince(local.db, shared, 0, "server", 10_000);
    expect((await boris.post(`/api/sync/${shared}/push`, { peer: "local-peer-0001", changes: mine.changes })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("hidden");
    await local.close();
  });
});
