import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { blockRenames, contentChores, databaseViews, pages } from "../src/db/schema.js";
import { readContent, type ProseMirrorNode } from "../src/collab.js";
import { blockIdsIn, renewCopiedBlockIds } from "../src/block-links.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});

const para = (text: string, blockId?: string) => ({ type: "paragraph", ...(blockId ? { attrs: { blockId } } : {}), content: [{ type: "text", text }] });
const write = async (pageId: string, content: unknown[]) => {
  const res = await boris.put(`/api/pages/${pageId}/content`, { content: { type: "doc", content } });
  expect(res.statusCode, res.body).toBe(200);
};
const ids = (pageId: string) => [...blockIdsIn(readContent(app.collab, app.db, pageId))];
const place = (c: Client, blockId: string, hint?: string) => c.get(`/api/blocks/${blockId}/place${hint ? `?page=${hint}` : ""}`);

describe("links to blocks", () => {
  it("find a block in its page, and in the page it moved to", async () => {
    const a = await boris.createPage(ws, "Notes");
    const b = await boris.createPage(ws, "Archive");
    await write(a, [para("Idée", "blk-1"), para("Autre")]);
    expect((await place(boris, "blk-1", a)).json()).toEqual({ pageId: a, blockId: "blk-1" });

    // Moved as the editor does: sent to the other page, then taken off this one.
    const moved = await boris.post(`/api/pages/${b}/content`, { content: { type: "doc", content: [para("Idée", "blk-1")] }, movedFrom: a });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(ids(b)).toEqual(["blk-1"]);
    await write(a, [para("Autre")]);

    expect((await place(boris, "blk-1", a)).json()).toEqual({ pageId: b, blockId: "blk-1" });
    expect((await place(boris, "blk-1")).json()).toEqual({ pageId: b, blockId: "blk-1" });
    expect((await place(boris, "nothing", a)).statusCode).toBe(404);
  });

  it("find a block moved into a page open in live editing, before that page is stored", async () => {
    const a = await boris.createPage(ws, "Notes");
    const b = await boris.createPage(ws, "Ouverte");
    await write(a, [para("Idée", "blk-live"), para("Autre")]);
    // Someone has the page open: what is sent to it is stored a few seconds later.
    const connection = await app.collab.openDirectConnection(b);
    try {
      const moved = await boris.post(`/api/pages/${b}/content`, { content: { type: "doc", content: [para("Idée", "blk-live")] }, movedFrom: a });
      expect(moved.statusCode, moved.body).toBe(200);
      app.db.update(pages).set({ contentJson: { type: "doc", content: [para("Autre")] } }).where(eq(pages.id, a)).run();
      expect((await place(boris, "blk-live", a)).json()).toEqual({ pageId: b, blockId: "blk-live" });
    } finally {
      await connection.disconnect();
    }
  });

  it("a version put back doesn't take the id of a block moved since: links still lead to where it is", async () => {
    const a = await boris.createPage(ws, "Notes");
    const b = await boris.createPage(ws, "Archive");
    await write(a, [para("Idée", "blk-h"), para("Autre", "blk-o")]);
    const { recordSnapshot } = await import("../src/history.js");
    recordSnapshot(app.db, a, { content: readContent(app.collab, app.db, a), now: new Date(Date.now() - 3600_000), force: true });
    await boris.post(`/api/pages/${b}/content`, { content: { type: "doc", content: [para("Idée", "blk-h")] }, movedFrom: a });
    await write(a, [para("Autre", "blk-o")]);
    recordSnapshot(app.db, a, { content: readContent(app.collab, app.db, a), now: new Date(Date.now() - 1000), force: true });
    const versions = (await boris.get(`/api/pages/${a}/history`)).json().versions as { id: string }[];
    const older = versions[versions.length - 1]!.id;

    expect((await boris.post(`/api/pages/${a}/history/${older}/restore-block`, { path: [0] })).json()).toEqual({ result: "inserted" });
    expect(ids(a)).toEqual(["blk-o"]);
    expect((await boris.post(`/api/pages/${a}/history/${older}/restore`, {})).statusCode).toBe(200);
    expect(ids(a)).toEqual(["blk-o"]);
    expect(ids(b)).toEqual(["blk-h"]);
    expect((await place(boris, "blk-h", a)).json()).toEqual({ pageId: b, blockId: "blk-h" });
  });

  it("rows created with content through the API: blocks with the id of a block elsewhere are copies", async () => {
    const a = await boris.createPage(ws, "A");
    await write(a, [para("x", "blk-r")]);
    const data = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tâches" })).json();
    const databaseId = (data.database ?? data.page ?? data).id as string;
    const res = await boris.post(`/api/databases/${databaseId}/rows`, { values: {}, content: { type: "doc", content: [para("x", "blk-r")] } });
    expect(res.statusCode, res.body).toBeLessThan(300);
    const row = (res.json().row ?? res.json()).id as string;
    expect(ids(row)).toEqual([]);
    expect((await place(boris, "blk-r", row)).json()).toEqual({ pageId: a, blockId: "blk-r" });
  });

  it("tell nothing to someone who can't read the page the block is in", async () => {
    const shared = await boris.createPage(ws, "Partagée");
    const secret = await boris.createPage(ws, "Secrète");
    await write(secret, [para("Code", "blk-secret")]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${shared}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await place(alice, "blk-secret", shared)).statusCode).toBe(404);
    expect((await place(alice, "blk-secret", secret)).statusCode).toBe(404);
    expect((await place(boris, "blk-secret", shared)).json().pageId).toBe(secret);
  });

  it("skip pages in the trash", async () => {
    const a = await boris.createPage(ws, "A");
    await write(a, [para("x", "blk-t")]);
    await boris.delete(`/api/pages/${a}`);
    expect((await place(boris, "blk-t", a)).statusCode).toBe(404);
  });

  it("moving blocks takes the right to edit the page they leave", async () => {
    const a = await boris.createPage(ws, "A");
    await write(a, [para("x", "blk-m")]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceWs = await alice.personalWorkspace();
    const mine = await alice.createPage(aliceWs, "À moi");
    await boris.put(`/api/pages/${a}/shares`, { userId: await alice.id(), role: "viewer" });
    const res = await alice.post(`/api/pages/${mine}/content`, { content: { type: "doc", content: [para("x", "blk-m")] }, movedFrom: a });
    expect(res.statusCode).toBe(404);
  });

  it("linked database views move with their block", async () => {
    const a = await boris.createPage(ws, "A");
    const b = await boris.createPage(ws, "B");
    const data = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tâches" })).json();
    const databaseId = (data.database ?? data.page ?? data).id as string;
    app.db
      .insert(databaseViews)
      .values({ id: "view-1", databaseId, name: "Vue", type: "table", config: {}, position: 0, ownerPageId: a, ownerBlockId: "link-1" })
      .run();
    const block = { type: "databaseBlock", attrs: { pageId: databaseId, linked: true, linkId: "link-1" } };
    const res = await boris.post(`/api/pages/${b}/content`, { content: { type: "doc", content: [block] }, movedFrom: a });
    expect(res.statusCode, res.body).toBe(200);
    expect(app.db.select().from(databaseViews).where(eq(databaseViews.id, "view-1")).get()!.ownerPageId).toBe(b);
  });
});

describe("copies of blocks", () => {
  it("blocks sent by the API with the id of a block elsewhere are copies: they lose it", async () => {
    const a = await boris.createPage(ws, "A");
    const b = await boris.createPage(ws, "B");
    await write(a, [para("x", "blk-c")]);
    await write(b, [para("x", "blk-c"), para("y", "blk-own")]);
    expect(ids(b)).toEqual(["blk-own"]);
    // Sent again to the page that has it: kept.
    await write(a, [para("x2", "blk-c")]);
    expect(ids(a)).toEqual(["blk-c"]);
  });

  it("duplicated pages get their own ids, and links within the copy lead to the copy", async () => {
    const a = await boris.createPage(ws, "Modèle");
    const link = { type: "text", text: "voir", marks: [{ type: "link", attrs: { href: `http://localhost:3000/page/${a}#block-blk-d` } }] };
    await write(a, [para("x", "blk-d"), { type: "paragraph", content: [link] }]);
    const copy = (await boris.post(`/api/pages/${a}/duplicate`)).json().page.id as string;
    const copied = ids(copy);
    expect(copied).toHaveLength(1);
    expect(copied[0]).not.toBe("blk-d");
    expect(JSON.stringify(readContent(app.collab, app.db, copy))).toContain(`/page/${copy}#block-${copied[0]}`);
    expect((await place(boris, "blk-d", a)).json().pageId).toBe(a);
  });

  it("copies made before get their own ids once, and old links to them still lead to them", async () => {
    const a = await boris.createPage(ws, "Original");
    const b = await boris.createPage(ws, "Copie");
    await write(a, [para("x", "blk-old")]);
    await write(b, [para("y")]);
    // As copies were made: the same id in both pages.
    app.db
      .update(pages)
      .set({ contentJson: { type: "doc", content: [para("y", "blk-old")] }, contentState: null })
      .where(eq(pages.id, b))
      .run();
    app.db.insert(contentChores).values({ name: "block-ids" }).run();
    expect(await renewCopiedBlockIds(app.db, app.collab)).toBe(1);
    expect(ids(a)).toEqual(["blk-old"]);
    const [renewed] = ids(b);
    expect(renewed).not.toBe("blk-old");
    expect(app.db.select().from(blockRenames).all()).toEqual([{ pageId: b, oldId: "blk-old", newId: renewed }]);
    expect((await place(boris, "blk-old", b)).json()).toEqual({ pageId: b, blockId: renewed });
    expect((await place(boris, "blk-old", a)).json()).toEqual({ pageId: a, blockId: "blk-old" });
    // Once.
    expect(await renewCopiedBlockIds(app.db, app.collab)).toBe(0);
  });

  it("renews ids in the live content of pages", async () => {
    const a = await boris.createPage(ws, "Original");
    const b = await boris.createPage(ws, "Copie");
    await write(a, [para("x", "blk-y")]);
    await write(b, [para("y", "blk-z")]);
    // The copy's stored state holds the original's id.
    const row = app.db.select().from(pages).where(eq(pages.id, b)).get()!;
    const { setProsemirrorJSON, encodeContent } = await import("../src/collab.js");
    const Y = await import("yjs");
    const doc = new Y.Doc();
    setProsemirrorJSON(doc, { type: "doc", content: [para("y", "blk-y")] } as ProseMirrorNode);
    const enc = encodeContent(doc);
    app.db.update(pages).set({ contentState: enc.state, contentJson: enc.json }).where(eq(pages.id, row.id)).run();
    app.db.insert(contentChores).values({ name: "block-ids" }).run();
    await renewCopiedBlockIds(app.db, app.collab);
    const stored = app.db.select().from(pages).where(eq(pages.id, b)).get()!;
    const fromState = new Y.Doc();
    Y.applyUpdate(fromState, new Uint8Array(stored.contentState!));
    const { yDocToProsemirrorJSON } = await import("../src/collab.js");
    const [renewed] = [...blockIdsIn(yDocToProsemirrorJSON(fromState))];
    expect(renewed).toBeTruthy();
    expect(renewed).not.toBe("blk-y");
    expect(ids(b)).toEqual([renewed]);
  });
});

describe("comments on moved blocks", () => {
  it("go with them, anchored on the same words in the page they went to", async () => {
    const { commentThreads, comments } = await import("../src/db/schema.js");
    const Y = await import("yjs");
    const a = await boris.createPage(ws, "A");
    const b = await boris.createPage(ws, "B");
    await write(b, [para("Déjà là"), { type: "paragraph" }]);
    await write(a, [para("reste"), para("Les abeilles dansent", "blk-c")]);
    const thread = (await boris.post(`/api/pages/${a}/comments`, { body: "Vraiment ?", anchor: { start: "AA==", end: "AA==" }, quote: "abeilles" })).json()
      .thread;
    await boris.post(`/api/comments/threads/${thread.id}/resolve`, { resolved: true });
    const other = (await boris.post(`/api/pages/${a}/comments`, { body: "Sur la page" })).json().thread;
    const listItem = { type: "bulletList", content: [{ type: "listItem", content: [para("un point")] }] };
    const res = await boris.post(`/api/pages/${b}/content`, {
      content: { type: "doc", content: [para("Les abeilles dansent", "blk-c"), listItem] },
      beforeBlankLine: true,
      movedFrom: a,
      threads: [
        { threadId: thread.id, start: { path: [0], offset: 4, inline: true }, end: { path: [0], offset: 12, inline: true } },
        // Someone else's thread, not on page A: stays.
        { threadId: "nope", start: { path: [1, 0, 0], offset: 0, inline: true }, end: { path: [1, 0, 0], offset: 2, inline: true } },
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    const moved = app.db.select().from(commentThreads).where(eq(commentThreads.id, thread.id)).get()!;
    expect(moved.pageId).toBe(b);
    expect(moved.resolvedAt).not.toBeNull();
    expect(app.db.select().from(comments).where(eq(comments.threadId, thread.id)).all()).toHaveLength(1);
    expect(app.db.select().from(commentThreads).where(eq(commentThreads.id, other.id)).get()!.pageId).toBe(a);

    // The anchor names the words "abeilles" in B's document.
    const row = app.db.select().from(pages).where(eq(pages.id, b)).get()!;
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(row.contentState!));
    const at = (b64: string) => Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(Buffer.from(b64, "base64")), doc)!;
    const start = at(moved.anchorStart!);
    const end = at(moved.anchorEnd!);
    expect(start.type).toBeInstanceOf(Y.XmlText);
    expect((start.type as InstanceType<typeof Y.XmlText>).toString()).toBe("Les abeilles dansent");
    expect([start.index, end.index]).toEqual([4, 12]);
    // Added before B's empty last line, after its own text.
    const fragment = doc.getXmlFragment("default");
    expect(fragment.get(1)).toBe((start.type as InstanceType<typeof Y.XmlText>).parent);
  });

  it("come back with the blocks when the move is undone, where the blocks were", async () => {
    const { commentThreads } = await import("../src/db/schema.js");
    const a = await boris.createPage(ws, "A");
    const b = await boris.createPage(ws, "B");
    await write(b, [para("Déjà là"), { type: "paragraph" }]);
    await write(a, [para("avant"), para("Les abeilles dansent", "blk-u"), para("après")]);
    const thread = (await boris.post(`/api/pages/${a}/comments`, { body: "Vraiment ?", anchor: { start: "AA==", end: "AA==" }, quote: "abeilles" })).json()
      .thread;
    const threads = [{ threadId: thread.id, start: { path: [0], offset: 4, inline: true }, end: { path: [0], offset: 12, inline: true } }];
    const listItem = { type: "bulletList", attrs: { blockId: "blk-l" }, content: [{ type: "listItem", content: [para("un point")] }] };
    await boris.post(`/api/pages/${b}/content`, {
      content: { type: "doc", content: [para("Les abeilles dansent", "blk-u"), listItem] },
      beforeBlankLine: true,
      movedFrom: a,
      threads,
    });
    await write(a, [para("avant"), para("après")]);
    expect(app.db.select().from(commentThreads).where(eq(commentThreads.id, thread.id)).get()!.pageId).toBe(b);

    const res = await boris.post(`/api/pages/${a}/undo-move`, { from: b, blockIds: ["blk-u", "blk-l"], at: 1, threads });
    expect(res.statusCode, res.body).toBe(200);
    const texts = (id: string) => (readContent(app.collab, app.db, id)?.content ?? []).map((n) => JSON.stringify(n).match(/"text":"([^"]*)"/)?.[1] ?? "");
    expect(texts(a)).toEqual(["avant", "Les abeilles dansent", "un point", "après"]);
    expect(texts(b)).toEqual(["Déjà là", ""]);
    expect(ids(a)).toEqual(["blk-u", "blk-l"]);
    expect(app.db.select().from(commentThreads).where(eq(commentThreads.id, thread.id)).get()!.pageId).toBe(a);
    expect((await place(boris, "blk-u", b)).json()).toEqual({ pageId: a, blockId: "blk-u" });

    // Once undone, there is nothing left to take back.
    expect((await boris.post(`/api/pages/${a}/undo-move`, { from: b, blockIds: ["blk-u", "blk-l"], at: 1 })).statusCode).toBe(409);
  });

  it("undoing a move takes the right to edit both pages", async () => {
    const a = await boris.createPage(ws, "A");
    await write(a, [para("x", "blk-v")]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const mine = await alice.createPage(await alice.personalWorkspace(), "À moi");
    await boris.put(`/api/pages/${a}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/pages/${mine}/undo-move`, { from: a, blockIds: ["blk-v"], at: 0 })).statusCode).toBe(404);
    expect(ids(a)).toEqual(["blk-v"]);
  });
});
