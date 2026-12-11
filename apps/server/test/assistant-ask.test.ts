import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { chunkText, words, CHUNK } from "../plugins/assistant/knowledge.js";
// @ts-expect-error plain JavaScript plugin
import { SOURCES_MARK } from "../plugins/assistant/server.js";

let app: FastifyInstance;
let boris: Client;
let fake: http.Server;
let base: string;
/** What the fake services received. */
let received: { url: string; headers: http.IncomingHttpHeaders; body: any }[];

const A = "/api/plugins/assistant";

/** A vector for a text: one dimension per theme, so that "roof" and "toiture" mean the same. */
const THEMES = [/toit|roof|tuile|couvreur/i, /budget|devis|euro|€/i, /chat|cat|gâteau|chocolat/i];
const vectorOf = (text: string) => THEMES.map((re) => (re.test(text) ? 1 : 0.01));

beforeEach(async () => {
  received = [];
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      received.push({ url: req.url ?? "", headers: req.headers, body });
      if (req.url === "/v1/embeddings") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: body.input.map((t: string, index: number) => ({ index, embedding: vectorOf(t) })) }));
        return;
      }
      if (req.url === "/api/embed") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ embeddings: body.input.map((t: string) => vectorOf(t)) }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (const p of ["La toiture ", "coûte 12 000 € [1]."])
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
      res.end();
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
});

afterEach(async () => {
  await app.close();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = (values: Record<string, unknown>) => boris.patch("/api/admin/plugins/assistant", { enabled: true, values });
const setText = (id: string, text: string) => app.db.update(pages).set({ contentText: text, updatedAt: new Date() }).where(eq(pages.id, id)).run();
/** The answer of /ask: the pages cited, and the text. */
const ask = async (c: Client, question: string, before: { role: string; content: string }[] = []) => {
  const res = await c.post(`${A}/ask`, { messages: [...before, { role: "user", content: question }] });
  if (res.statusCode !== 200) return { status: res.statusCode, message: res.json().message as string, sources: [], text: "" };
  expect(res.body.startsWith(SOURCES_MARK)).toBe(true);
  const nl = res.body.indexOf("\n");
  return {
    status: 200,
    message: "",
    sources: JSON.parse(res.body.slice(1, nl)).sources as { n: number; id: string; title: string }[],
    text: res.body.slice(nl + 1),
  };
};
const lastPrompt = () => {
  const chat = received.filter((r) => r.url.endsWith("/chat/completions"));
  const body = chat[chat.length - 1]!.body;
  return body.messages[body.messages.length - 1].content as string;
};

describe("AI assistant: questions on everything one can read", () => {
  it("cuts pages into passages and words", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("Un.\n\nDeux.")).toEqual(["Un.\n\nDeux."]);
    const long = Array.from({ length: 40 }, (_, i) => `Paragraphe numéro ${i} avec un peu de texte pour remplir la ligne.`).join("\n\n");
    const chunks = chunkText(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK);
    expect(chunks.join("\n\n")).toBe(long);
    // A paragraph with no blank line is cut too.
    expect(chunkText("mot ".repeat(1000)).every((c: string) => c.length <= CHUNK)).toBe(true);
    expect(words("Les Toitures d'Élise")).toEqual(["les", "toiture", "elise"]);
  });

  it("answers from the pages found by words, cites them, and only those the person may read", async () => {
    await enable({ provider: "openai", address: `${base}/v1`, apiKey: "sk-local" });
    const ws = await boris.personalWorkspace();
    const toit = await boris.createPage(ws, "Travaux de la maison");
    setText(toit, "Le devis du couvreur pour la toiture est de 12 000 €.\n\nLes travaux commencent en mars.");
    const cuisine = await boris.createPage(ws, "Recettes");
    setText(cuisine, "Gâteau au chocolat : 200 g de chocolat noir.");

    const info = (await boris.get(`${A}/info`)).json();
    expect(info.workspace).toMatchObject({ meaning: false, ready: true });

    const a = await ask(boris, "Combien coûte la toiture ?");
    expect(a.status).toBe(200);
    expect(a.sources).toEqual([{ n: 1, id: toit, title: "Travaux de la maison", icon: null, kind: "page" }]);
    expect(a.text).toBe("La toiture coûte 12 000 € [1].");
    // Only the passages found are sent, numbered, with the question, never the other pages.
    const prompt = lastPrompt();
    expect(prompt).toContain('<source n="1" title="Travaux de la maison">');
    expect(prompt).toContain("12 000 €");
    expect(prompt).not.toContain("chocolat");
    expect(prompt.endsWith("Combien coûte la toiture ?")).toBe(true);
    const chat = received.filter((r) => r.url.endsWith("/chat/completions"));
    expect(chat[0]!.body.messages[0].content).toContain("cite the page");
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);

    // Alice can't read Boris's personal pages: nothing is found for her, and the model isn't asked.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const before = received.length;
    const b = await ask(alice, "Combien coûte la toiture ?");
    expect(b.sources).toEqual([]);
    expect(b.text).toContain("rien trouvé");
    expect(received.length).toBe(before);

    // Once the page is shared with her, she finds it.
    expect((await boris.put(`/api/pages/${toit}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);
    expect((await ask(alice, "toiture")).sources.map((s) => s.id)).toEqual([toit]);

    // A page put in the trash is no longer cited.
    await boris.delete(`/api/pages/${toit}`);
    expect((await ask(boris, "toiture")).sources).toEqual([]);
  });

  it("finds pages by meaning with embeddings, and looks for a follow-up with the question before it", async () => {
    await enable({ provider: "openai", address: `${base}/v1`, apiKey: "sk-local", embeddings: "openai" });
    const ws = await boris.personalWorkspace();
    const toit = await boris.createPage(ws, "Maison");
    setText(toit, "Le couvreur remplace les tuiles en mars.");
    const chat = await boris.createPage(ws, "Animaux");
    setText(chat, "Mon chat dort toute la journée.");
    // The index is built in the background: one round now.
    await waitFor(async () => (await boris.get(`${A}/info`)).json().workspace.ready === true);
    const embedded = received.filter((r) => r.url === "/v1/embeddings");
    expect(embedded[0]!.headers.authorization).toBe("Bearer sk-local");
    expect(embedded[0]!.body.model).toBe("text-embedding-3-small");

    // No word in common with the page: found by meaning.
    const a = await ask(boris, "When will the roof be repaired?");
    expect(a.sources[0]!.id).toBe(toit);
    expect(lastPrompt()).toContain("tuiles");
    expect(received[received.length - 2]!.url).toBe("/v1/embeddings");

    // "And the cat?" after a question: both are looked for.
    const b = await ask(boris, "et le chat ?", [
      { role: "user", content: "Que fait le couvreur ?" },
      { role: "assistant", content: "Il remplace les tuiles [1]." },
    ]);
    expect(b.sources.map((s) => s.id)).toContain(chat);
  });

  it("uses a local Ollama for the search by meaning, and can be turned off", async () => {
    await enable({ provider: "anthropic", apiKey: "sk-ant", embeddings: "ollama", embeddingAddress: base, embeddingModel: "bge-m3" });
    const ws = await boris.personalWorkspace();
    const p = await boris.createPage(ws, "Budget 2027");
    setText(p, "Le budget prévoit 3 000 € pour le jardin.");
    await waitFor(async () => (await boris.get(`${A}/info`)).json().workspace.ready === true);
    const embedded = received.filter((r) => r.url === "/api/embed");
    expect(embedded[0]!.body).toMatchObject({ model: "bge-m3" });
    expect(embedded[0]!.headers.authorization).toBeUndefined();

    await enable({ provider: "anthropic", apiKey: "sk-ant", askWorkspace: false });
    expect((await boris.get(`${A}/info`)).json().workspace).toBeNull();
    const res = await boris.post(`${A}/ask`, { messages: [{ role: "user", content: "budget" }] });
    expect(res.statusCode).toBe(404);
  });

  it("checks the question, the guests and the daily limit before searching", async () => {
    const res = await boris.post(`${A}/ask`, { messages: [{ role: "user", content: "x" }] });
    expect(res.statusCode).toBe(404); // The plugin is off.
    await enable({ provider: "openai", address: `${base}/v1`, dailyLimit: 1 });
    expect((await boris.post(`${A}/ask`, { messages: [] })).statusCode).toBe(400);
    expect((await boris.post(`${A}/ask`, { messages: [{ role: "assistant", content: "Bonjour" }] })).statusCode).toBe(400);
    const ws = await boris.personalWorkspace();
    setText(await boris.createPage(ws, "Note"), "Un mot rare : zygomatique.");
    expect((await ask(boris, "zygomatique")).status).toBe(200);
    const again = await ask(boris, "zygomatique");
    expect(again.status).toBe(429);
  });
});

async function waitFor(test: () => Promise<boolean>, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("timed out");
}
