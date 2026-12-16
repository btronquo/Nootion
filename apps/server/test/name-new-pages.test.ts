import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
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

describe("naming a page as soon as it's created", () => {
  it("is a personal setting, on by default", async () => {
    expect((await alice.get("/api/auth/me")).json().user.nameNewPages).toBe(true);
    const res = await alice.patch("/api/auth/me", { nameNewPages: false });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().user.nameNewPages).toBe(false);
    expect((await alice.get("/api/auth/me")).json().user.nameNewPages).toBe(false);
    expect((await boris.get("/api/auth/me")).json().user.nameNewPages).toBe(true);
    expect((await alice.patch("/api/auth/me", { nameNewPages: "yes" })).statusCode).toBe(400);
    expect((await alice.patch("/api/auth/me", { nameNewPages: true })).json().user.nameNewPages).toBe(true);
  });
});
