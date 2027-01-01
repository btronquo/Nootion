import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let aliceId: string;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = (await alice.get("/api/auth/me")).json().user.id;
  space = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

const newDatabase = async () => (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Recettes" })).json().database.id as string;
const views = async (c: Client, db: string) => (await c.get(`/api/databases/${db}`)).json().database.views as { id: string; name: string; config: Record<string, unknown> }[];

describe("default currency of an account", () => {
  it("is the euro until the person picks another, for them alone", async () => {
    expect((await boris.get("/api/auth/me")).json().user.defaultCurrency).toBe("EUR");
    const res = await boris.patch("/api/auth/me", { defaultCurrency: "GBP" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().user.defaultCurrency).toBe("GBP");
    expect((await alice.get("/api/auth/me")).json().user.defaultCurrency).toBe("EUR");
    expect((await boris.patch("/api/auth/me", { defaultCurrency: "pounds" })).statusCode).toBe(400);
  });

  it("is the currency of the currency columns the person creates, or turns into currency", async () => {
    await boris.patch("/api/auth/me", { defaultCurrency: "USD" });
    const db = await newDatabase();
    const budget = (await boris.post(`/api/databases/${db}/properties`, { name: "Budget", type: "currency" })).json().property;
    expect(budget.config).toMatchObject({ currency: "USD", decimals: 2 });
    // A currency given with the column wins.
    const price = (await boris.post(`/api/databases/${db}/properties`, { name: "Prix", type: "currency", config: { currency: "CHF" } })).json().property;
    expect(price.config.currency).toBe("CHF");
    const amount = (await boris.post(`/api/databases/${db}/properties`, { name: "Montant", type: "number" })).json().property;
    expect((await boris.patch(`/api/databases/${db}/properties/${amount.id}`, { type: "currency" })).statusCode).toBe(200);
    const props = (await boris.get(`/api/databases/${db}`)).json().database.properties as { id: string; config: { currency?: string } }[];
    expect(props.find((p) => p.id === amount.id)?.config.currency).toBe("USD");
  });
});

describe("view tabs", () => {
  it("keep an icon of their own, and lose it", async () => {
    const db = await newDatabase();
    const [table] = await views(boris, db);
    const icon = "lucide:chef-hat";
    expect((await boris.patch(`/api/databases/${db}/views/${table!.id}`, { config: { ...table!.config, icon } })).statusCode).toBe(200);
    expect((await views(boris, db))[0]!.config.icon).toBe(icon);
    expect((await boris.patch(`/api/databases/${db}/views/${table!.id}`, { config: { icon: "x".repeat(65) } })).statusCode).toBe(400);
    expect((await boris.patch(`/api/databases/${db}/views/${table!.id}`, { config: {} })).statusCode).toBe(200);
    expect((await views(boris, db))[0]!.config.icon).toBeUndefined();
  });

  it("are put in a new order, all of them, by the database's editors", async () => {
    const db = await newDatabase();
    for (const name of ["Petit-déjeuner", "Desserts"]) await boris.post(`/api/databases/${db}/views`, { name, type: "gallery" });
    const [a, b, c] = (await views(boris, db)).map((v) => v.id);
    const res = await boris.put(`/api/databases/${db}/views/order`, { viewIds: [c, a, b] });
    expect(res.statusCode, res.body).toBe(200);
    expect((await views(boris, db)).map((v) => v.id)).toEqual([c, a, b]);

    // Every view, each once.
    expect((await boris.put(`/api/databases/${db}/views/order`, { viewIds: [a, b] })).statusCode).toBe(400);
    expect((await boris.put(`/api/databases/${db}/views/order`, { viewIds: [a, a, b] })).statusCode).toBe(400);
    expect((await boris.put(`/api/databases/${db}/views/order`, { viewIds: [a, b, "other"] })).statusCode).toBe(400);
    expect((await boris.put(`/api/databases/${db}/views/order`, { viewIds: ["other", a, b] })).statusCode).toBe(404);

    // A reader can't.
    await boris.put(`/api/pages/${db}/shares`, { userId: aliceId, role: "viewer" });
    const refused = await alice.put(`/api/databases/${db}/views/order`, { viewIds: [a, b, c] });
    expect(refused.statusCode).toBe((await alice.patch(`/api/databases/${db}/views/${a}`, { name: "Tout" })).statusCode);
    expect(refused.statusCode).toBeGreaterThanOrEqual(400);
    expect((await views(boris, db)).map((v) => v.id)).toEqual([c, a, b]);
  });
});
