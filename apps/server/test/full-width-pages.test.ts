import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  space = await alice.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

const fullWidth = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).json().page.fullWidth as boolean;
const newPage = async (body: Record<string, unknown> = {}) => (await alice.post("/api/pages", { workspaceId: space, title: "P", ...body })).json().page.id as string;

describe("starting pages full width (#146)", () => {
  it("is a personal setting, off by default", async () => {
    expect((await alice.get("/api/auth/me")).json().user.fullWidthPages).toBe(false);
    expect(await fullWidth(alice, await newPage())).toBe(false);
    const res = await alice.patch("/api/auth/me", { fullWidthPages: true });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().user.fullWidthPages).toBe(true);
    expect((await boris.get("/api/auth/me")).json().user.fullWidthPages).toBe(false);
    expect((await alice.patch("/api/auth/me", { fullWidthPages: "yes" })).statusCode).toBe(400);
  });

  it("applies to the pages, databases, rows, notes and daily notes the person creates", async () => {
    await alice.patch("/api/auth/me", { fullWidthPages: true });
    expect(await fullWidth(alice, await newPage())).toBe(true);
    // A page can still ask for the narrow column.
    expect(await fullWidth(alice, await newPage({ fullWidth: false }))).toBe(false);
    const db = (await alice.post("/api/databases", { workspaceId: space, parentId: null, title: "Tâches" })).json().database;
    expect(await fullWidth(alice, db.id)).toBe(true);
    const row = (await alice.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row;
    expect(await fullWidth(alice, row.id)).toBe(true);
    const note = (await alice.post("/api/inbox", { text: "Idée" })).json().page;
    expect(await fullWidth(alice, note.id)).toBe(true);
    const day = await alice.post("/api/journal/day", { date: "2026-12-27" });
    expect(day.statusCode, day.body).toBe(200);
    expect(await fullWidth(alice, day.json().page.id)).toBe(true);
  });

  it("is listed with the other page settings in the space's pages", async () => {
    const id = await newPage();
    await alice.patch(`/api/pages/${id}`, { fullWidth: true, font: "serif", locked: true });
    const page = (await alice.get(`/api/workspaces/${space}/pages`)).json().pages.find((p: { id: string }) => p.id === id);
    expect(page).toMatchObject({ fullWidth: true, locked: true, font: "serif", description: "" });
  });
});
