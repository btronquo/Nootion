import http from "node:http";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

interface Received {
  headers: http.IncomingHttpHeaders;
  raw: string;
  body: Record<string, unknown>;
}

let app: FastifyInstance;
let boris: Client;
let ws: string;
let server: http.Server;
let hook: string;
let received: Received[];

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
  received = [];
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      received.push({ headers: req.headers, raw, body: JSON.parse(raw) });
      res.end("ok");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  hook = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  // The test server is on this machine.
  await boris.put("/api/admin/settings", { webhookPrivateNetworks: true });
});

afterEach(async () => {
  await new Promise((r) => server.close(r));
});

const settle = () => app.automations.idle();

/** What a receiver does with a Standard Webhooks request: the signature of "<id>.<timestamp>.<body>". */
function verify(secret: string, r: Received): boolean {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${r.headers["webhook-id"]}.${r.headers["webhook-timestamp"]}.${r.raw}`).digest("base64");
  return String(r.headers["webhook-signature"])
    .split(" ")
    .some((s) => s === `v1,${expected}`);
}

describe("webhook signatures", () => {
  it("signs with the server's secret, which only administrators see and change", async () => {
    expect((await boris.get("/api/admin/webhook-secret")).json()).toEqual({ secret: null });
    const page = await boris.createPage(ws, "Boutons");
    const automation = (
      await boris.post(`/api/pages/${page}/automations`, {
        trigger: { type: "page_added" },
        steps: [{ type: "webhook", url: hook, sign: true }],
      })
    ).json().automation;

    // No secret yet: the request isn't sent unsigned, the run says why.
    await boris.createPage(ws, "Sans secret", page);
    await settle();
    expect(received).toHaveLength(0);
    const [run] = (await boris.get(`/api/pages/${page}/automations`)).json().automations[0].runs;
    expect(run.error).toMatch(/secret de signature/);

    const secret = (await boris.post("/api/admin/webhook-secret", {})).json().secret as string;
    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect((await boris.get("/api/admin/webhook-secret")).json()).toEqual({ secret });
    expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ privateNetworks: true, signing: true });
    // Kept encrypted, beside the settings, which don't show it.
    expect(JSON.stringify((await boris.get("/api/admin/settings")).json())).not.toContain(secret);

    const before = Math.floor(Date.now() / 1000);
    await boris.createPage(ws, "Signée", page);
    await settle();
    expect(received).toHaveLength(1);
    const [r] = received;
    expect(r!.headers["webhook-id"]).toMatch(/^msg_[0-9a-f-]{36}$/);
    expect(Number(r!.headers["webhook-timestamp"])).toBeGreaterThanOrEqual(before);
    expect(verify(secret, r!)).toBe(true);
    // Change the first key character to one it surely isn't (a random secret can start with "A").
    const wrong = `whsec_${secret[6] === "A" ? "B" : "A"}${secret.slice(7)}`;
    expect(wrong).not.toBe(secret);
    expect(verify(wrong, r!)).toBe(false);

    // Unsigned steps send no signature.
    await boris.put(`/api/automations/${automation.id}`, { trigger: { type: "page_added" }, steps: [{ type: "webhook", url: hook }] });
    await boris.createPage(ws, "Non signée", page);
    await settle();
    expect(received[1]!.headers["webhook-signature"]).toBeUndefined();

    // A new secret replaces the old one; removed, signing stops.
    const renewed = (await boris.post("/api/admin/webhook-secret", {})).json().secret;
    expect(renewed).not.toBe(secret);
    expect((await boris.delete("/api/admin/webhook-secret")).statusCode).toBe(200);
    expect((await boris.get("/api/admin/webhook-secret")).json()).toEqual({ secret: null });

    // Only administrators.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get("/api/admin/webhook-secret")).statusCode).toBe(403);
    expect((await alice.post("/api/admin/webhook-secret", {})).statusCode).toBe(403);
    expect((await alice.get("/api/buttons/webhook-policy")).json()).toEqual({ privateNetworks: true, signing: false });

    const log = (await boris.get("/api/admin/audit?category=settings")).json().events.map((e: { action: string }) => e.action);
    expect(log).toEqual(expect.arrayContaining(["settings.webhook_secret_created", "settings.webhook_secret_removed"]));
  });
});

describe("automations of a page", () => {
  it("call a webhook with each note captured into the inbox, its content included", async () => {
    const inbox = (await boris.get("/api/inbox")).json().pageId as string;
    expect(
      (
        await boris.post(`/api/pages/${inbox}/automations`, {
          name: "Résumer",
          trigger: { type: "page_added" },
          steps: [{ type: "webhook", url: hook }],
        })
      ).statusCode,
    ).toBe(200);

    const note = (await boris.post("/api/inbox", { text: "Idée de cadeau\nUn **livre** sur les trains", url: "https://example.com/train" })).json().page;
    await settle();
    expect(received).toHaveLength(1);
    expect(received[0]!.body).toMatchObject({
      page: { id: note.id, title: "Idée de cadeau", url: `${app.config.appUrl}/page/${note.id}` },
      row: null,
    });
    const content = (received[0]!.body.page as { content: string }).content;
    expect(content).toContain("Un **livre** sur les trains");
    expect(content).toContain("https://example.com/train");

    const [run] = (await boris.get(`/api/pages/${inbox}/automations`)).json().automations[0].runs;
    expect(run).toMatchObject({ rowId: note.id, rowTitle: "Idée de cadeau", error: null });
  });

  it("go off for a page created or moved under it, not for the pages their own steps create", async () => {
    const parent = await boris.createPage(ws, "Projets");
    const elsewhere = await boris.createPage(ws, "Ailleurs");
    await boris.post(`/api/pages/${parent}/automations`, {
      trigger: { type: "page_added" },
      steps: [
        // Creating a page under the same parent would loop, if it counted.
        { type: "create_page", parentId: parent, title: "Suivi de {{page.title}}", content: "{{page.content}}" },
        { type: "webhook", url: hook, body: '{"titre": "{{page.title}}", "texte": "{{page.content}}"}' },
      ],
    });

    const made = (await boris.post("/api/pages", { workspaceId: ws, parentId: parent, title: "Cuisine", markdown: 'Repeindre les "murs"' })).json().page;
    await settle();
    expect(received).toHaveLength(1);
    expect(received[0]!.body.titre).toBe("Cuisine");
    expect(String(received[0]!.body.texte).trim()).toBe('Repeindre les "murs"');

    // Moved there from elsewhere; a page moved within the same parent doesn't count.
    const moved = await boris.createPage(ws, "Jardin", elsewhere);
    await boris.post(`/api/pages/${moved}/move`, { parentId: parent, index: 0 });
    await boris.post(`/api/pages/${moved}/move`, { parentId: parent, index: 1 });
    // Under another page, nothing.
    await boris.createPage(ws, "Rien", elsewhere);
    await settle();
    expect(received.map((r) => r.body.titre)).toEqual(["Cuisine", "Jardin"]);
    // The follow-up pages were made, and set nothing off again.
    expect(made.id).toBeTruthy();
    const titles = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages.map((p: { title: string }) => p.title);
    expect(titles).toEqual(expect.arrayContaining(["Suivi de Cuisine", "Suivi de Jardin"]));
    expect(titles.filter((t: string) => t.startsWith("Suivi de Suivi"))).toEqual([]);
  });

  it("only take the page trigger, without changing a row, and only for the page's editors", async () => {
    const page = await boris.createPage(ws, "Page");
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Base" })).json().database.id;
    const steps = [{ type: "webhook", url: hook }];
    expect((await boris.post(`/api/pages/${page}/automations`, { trigger: { type: "row_added" }, steps })).statusCode).toBe(400);
    expect(
      (await boris.post(`/api/pages/${page}/automations`, { trigger: { type: "page_added" }, steps: [{ type: "update_row", values: {} }] })).statusCode,
    ).toBe(400);
    expect((await boris.post(`/api/databases/${database}/automations`, { trigger: { type: "page_added" }, steps })).statusCode).toBe(400);
    // A database isn't a page here, nor a page a database.
    expect((await boris.post(`/api/pages/${database}/automations`, { trigger: { type: "page_added" }, steps })).statusCode).toBe(404);
    expect((await boris.get(`/api/databases/${page}/automations`)).statusCode).toBe(404);

    const made = (await boris.post(`/api/pages/${page}/automations`, { trigger: { type: "page_added" }, steps })).json().automation;
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.get(`/api/pages/${page}/automations`)).statusCode).toBe(404);
    expect((await alice.delete(`/api/automations/${made.id}`)).statusCode).toBe(404);
    expect((await boris.delete(`/api/automations/${made.id}`)).statusCode).toBe(200);
  });
});
