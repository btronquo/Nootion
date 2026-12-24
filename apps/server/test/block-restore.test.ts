import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { CONTENT_VERSION, diffBlocks } from "@nootion/shared";
import { recordSnapshot } from "../src/history.js";
import { planBlockRestore } from "../src/block-restore.js";
import { readContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let base: string;
let boris: Client;
const providers: HocuspocusProvider[] = [];

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  boris = await setupAdmin(app);
});

afterEach(async () => {
  for (const p of providers.splice(0)) {
    p.destroy();
    p.configuration.websocketProvider.destroy();
  }
  await app.close();
});

const p = (text: string, attrs?: Record<string, unknown>): ProseMirrorNode => ({
  type: "paragraph",
  ...(attrs ? { attrs } : {}),
  content: [{ type: "text", text }],
});
const h = (text: string): ProseMirrorNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const li = (text: string): ProseMirrorNode => ({ type: "listItem", content: [p(text)] });
const ul = (...items: string[]): ProseMirrorNode => ({ type: "bulletList", content: items.map(li) });
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const texts = (d: ProseMirrorNode): string[] =>
  (d.content ?? []).flatMap((n) =>
    n.type === "bulletList" ? (n.content ?? []).map((i) => `• ${i.content?.[0]?.content?.[0]?.text ?? ""}`) : [n.content?.[0]?.text ?? ""],
  );

describe("working out where a block goes back", () => {
  it("puts a removed block after the block that came before it, even if others moved", () => {
    const old = doc(h("Titre"), p("A"), p("B"), p("C"));
    const live = doc(p("Nouveau"), h("Titre"), p("A"), p("C"));
    expect(planBlockRestore(live, old, [2])).toEqual({ kind: "insert", path: [3], node: p("B") });
    // Nothing before it left: before the block that followed it.
    expect(planBlockRestore(doc(p("X"), p("C")), old, [2])).toMatchObject({ kind: "insert", path: [1] });
    // The nearest block still there wins: here the one after it, as the one before was rewritten.
    const meeting = doc(h("Décisions"), p("Sortie le 15"), p("Budget"), p("Prochaine réunion"));
    expect(planBlockRestore(doc(h("Décisions"), p("Sortie fin janvier"), p("Prochaine réunion")), meeting, [2])).toMatchObject({ kind: "insert", path: [2] });
    // Nothing around it left: at the end, before the empty last line.
    expect(planBlockRestore(doc(p("X"), { type: "paragraph" }), old, [2])).toMatchObject({ kind: "insert", path: [1] });
  });

  it("puts back the older form of a block in place of what it became, or says it is still there", () => {
    const old = doc(p("A"), p("Ancien texte"), p("C"));
    const later = doc(p("A"), p("Texte revu"), p("C"));
    const live = doc(p("A"), p("Texte revu", { blockId: "b1" }), p("C"));
    const plan = planBlockRestore(live, old, [1], { doc: later, path: [1] });
    // It keeps the anchor of the block it replaces, so links to it still work.
    expect(plan).toEqual({ kind: "replace", path: [1], node: p("Ancien texte", { blockId: "b1" }) });
    expect(planBlockRestore(doc(p("A"), p("Ancien texte", { editedAt: "x" })), old, [1])).toEqual({ kind: "already" });
    expect(planBlockRestore(live, old, [7])).toBeNull();
  });

  it("restores one item of a list, or the list around it when the whole list is gone", () => {
    const old = doc(p("Courses"), ul("pain", "lait", "œufs"));
    expect(planBlockRestore(doc(p("Courses"), ul("pain", "œufs", "beurre")), old, [1, 1])).toEqual({ kind: "insert", path: [1, 1], node: li("lait") });
    expect(planBlockRestore(doc(p("Courses"), p("fin")), old, [1, 1])).toEqual({ kind: "insert", path: [1], node: ul("lait") });
  });

  it("pairs a changed block with what it became in the changes", () => {
    const changes = diffBlocks(doc(p("A"), p("B"), ul("x", "y")), doc(p("A"), p("B2"), ul("x", "y2")));
    const removed = changes.filter((c) => c.kind === "removed");
    expect(removed.map((c) => [c.block.path, c.replaces?.path])).toEqual([
      [[1], [1]],
      [
        [2, 1],
        [2, 1],
      ],
    ]);
  });
});

async function setup(title: string, older: ProseMirrorNode, now: ProseMirrorNode) {
  const ws = await boris.personalWorkspace();
  const page = await boris.createPage(ws, title);
  const t0 = new Date(Date.now() - 3600_000);
  expect((await boris.put(`/api/pages/${page}/content`, { content: older })).statusCode).toBe(200);
  recordSnapshot(app.db, page, { content: older, now: t0, force: true });
  expect((await boris.put(`/api/pages/${page}/content`, { content: now })).statusCode).toBe(200);
  recordSnapshot(app.db, page, { content: now, now: new Date(Date.now() - 1000), force: true });
  const list = (await boris.get(`/api/pages/${page}/history`)).json().versions as { id: string }[];
  const find = async (content: ProseMirrorNode) => {
    for (const v of list) if (JSON.stringify((await boris.get(`/api/pages/${page}/history/${v.id}`)).json().content) === JSON.stringify(content)) return v.id;
    throw new Error("version not found");
  };
  return { page, oldId: await find(older), newId: await find(now), count: list.length };
}

describe("restoring one block", { timeout: 20000 }, () => {
  it("puts a deleted paragraph back and leaves the rest of the page as it is", async () => {
    const { page, oldId, count } = await setup("Notes", doc(p("Un"), p("Deux"), p("Trois")), doc(p("Un"), p("Trois"), p("Quatre")));
    const res = await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1] });
    expect(res.json()).toEqual({ result: "inserted" });
    expect(texts(readContent(app.collab, app.db, page))).toEqual(["Un", "Deux", "Trois", "Quatre"]);
    // Again: it is already there.
    expect((await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1] })).json()).toEqual({ result: "already" });
    // The page as it was before is kept in the history.
    const versions = (await boris.get(`/api/pages/${page}/history`)).json().versions as { id: string; authors: { name: string }[] }[];
    expect(versions[0]!.authors.map((a) => a.name)).toEqual(["Boris"]);
    expect(versions.length).toBeGreaterThan(count);
  });

  it("puts back the older wording of a changed paragraph in its place", async () => {
    const { page, oldId, newId } = await setup("Texte", doc(p("Intro"), p("Phrase d'origine"), p("Fin")), doc(p("Intro"), p("Phrase réécrite"), p("Fin")));
    const res = await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1], replaces: { versionId: newId, path: [1] } });
    expect(res.json()).toEqual({ result: "replaced" });
    expect(texts(readContent(app.collab, app.db, page))).toEqual(["Intro", "Phrase d'origine", "Fin"]);
  });

  it("reaches an editor that has the page open", async () => {
    const { page, oldId } = await setup("Ouverte", doc(p("A"), ul("x", "y", "z")), doc(p("A"), ul("x", "z")));
    const cookie = boris.cookie;
    class CookieWebSocket extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols, { headers: { cookie } });
      }
    }
    const ydoc = new Y.Doc();
    const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab?cv=${CONTENT_VERSION}`, WebSocketPolyfill: CookieWebSocket });
    const provider = new HocuspocusProvider({ websocketProvider, name: page, document: ydoc, token: "session" });
    provider.attach();
    providers.push(provider);
    await new Promise<void>((resolve) => provider.on("synced", () => resolve()));
    expect((await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1, 1] })).json()).toEqual({ result: "inserted" });
    await new Promise((r) => setTimeout(r, 400));
    const xml = ydoc.getXmlFragment("default").toString();
    expect(xml.indexOf(">x<")).toBeLessThan(xml.indexOf(">y<"));
    expect(xml.indexOf(">y<")).toBeLessThan(xml.indexOf(">z<"));
  });

  it("needs edit rights and an unlocked page", async () => {
    const { page, oldId } = await setup("Privé", doc(p("A"), p("B")), doc(p("A")));
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1] })).statusCode).toBe(404);
    await boris.patch(`/api/pages/${page}`, { locked: true });
    expect((await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [1] })).statusCode).toBe(423);
    await boris.patch(`/api/pages/${page}`, { locked: false });
    expect((await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [9] })).statusCode).toBe(404);
    expect((await boris.post(`/api/pages/${page}/history/${oldId}/restore-block`, { path: [] })).statusCode).toBe(400);
  });

  it("can be turned off in the account settings", async () => {
    expect((await boris.get("/api/auth/me")).json().user.blockRestore).toBe(true);
    await boris.patch("/api/auth/me", { blockRestore: false });
    expect((await boris.get("/api/auth/me")).json().user.blockRestore).toBe(false);
  });
});
