import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});

const text = (t: string) => ({ type: "text", text: t });
const para = (t: string, blockId?: string) => ({ type: "paragraph", ...(blockId ? { attrs: { blockId } } : {}), content: [text(t)] });
const ref = (target: string, pageId: string) => ({ type: "blockMention", attrs: { target, pageId } });
const write = async (pageId: string, content: unknown[]) => {
  const res = await boris.put(`/api/pages/${pageId}/content`, { content: { type: "doc", content } });
  expect(res.statusCode, res.body).toBe(200);
};
const preview = (c: Client, blockId: string, page: string) => c.get(`/api/blocks/${blockId}/preview?page=${page}`);

describe("references to blocks", () => {
  it("show the block's text as it is now, and follow it when it moves", async () => {
    const source = await boris.createPage(ws, "Recherche");
    const other = await boris.createPage(ws, "Archive");
    await write(source, [para("Les abeilles dansent pour indiquer les fleurs", "blk-1")]);
    let res = await preview(boris, "blk-1", source);
    expect(res.json().block).toMatchObject({
      pageId: source,
      blockId: "blk-1",
      pageTitle: "Recherche",
      text: "Les abeilles dansent pour indiquer les fleurs",
      type: "paragraph",
    });

    await write(source, [para("Les abeilles dansent", "blk-1")]);
    expect((await preview(boris, "blk-1", source)).json().block.text).toBe("Les abeilles dansent");

    await boris.post(`/api/pages/${other}/content`, { content: { type: "doc", content: [para("Les abeilles dansent", "blk-1")] }, movedFrom: source });
    await write(source, [para("vide")]);
    res = await preview(boris, "blk-1", source);
    expect(res.json().block).toMatchObject({ pageId: other, pageTitle: "Archive" });

    await write(other, [para("vide")]);
    expect((await preview(boris, "blk-1", source)).statusCode).toBe(404);
  });

  it("come several at once, each as on its own, null for those the user can't read", async () => {
    const source = await boris.createPage(ws, "Recherche");
    const secret = await boris.createPage(ws, "Secrète");
    await write(source, [para("Un", "blk-a"), para("Deux", "blk-b")]);
    await write(secret, [para("Code", "blk-s")]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${source}/shares`, { userId: await alice.id(), role: "viewer" });
    const refs = [
      { target: "blk-a", page: source },
      { target: "blk-b", page: source },
      { target: "blk-s", page: secret },
      { target: "blk-a", page: null },
    ];
    const res = await alice.post("/api/blocks/previews", { refs });
    expect(res.statusCode, res.body).toBe(200);
    const blocks = res.json().blocks;
    expect(blocks[`blk-a ${source}`]).toMatchObject({ text: "Un", pageId: source });
    expect(blocks[`blk-b ${source}`]).toMatchObject({ text: "Deux" });
    expect(blocks[`blk-s ${secret}`]).toBeNull();
    expect(blocks["blk-a "]).toMatchObject({ text: "Un" });
    expect((await boris.post("/api/blocks/previews", { refs })).json().blocks[`blk-s ${secret}`]).toMatchObject({ text: "Code" });
  });

  it("are made from blocks found by their words, given an id when they have none", async () => {
    const source = await boris.createPage(ws, "Recherche");
    const secret = await boris.createPage(ws, "Secrète");
    const list = { type: "bulletList", content: [{ type: "listItem", content: [para("Les abeilles butinent")] }] };
    await write(source, [para("Les abeilles dansent", "blk-d"), list, para("Rien à voir")]);
    await write(secret, [para("Les abeilles secrètes", "blk-x")]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${source}/shares`, { userId: await alice.id(), role: "editor" });

    const found = (await alice.get(`/api/blocks/search?q=${encodeURIComponent("abeil")}`)).json().blocks;
    expect(found.map((b: { text: string }) => b.text)).toEqual(["Les abeilles dansent", "Les abeilles butinent"]);
    expect(found[0]).toMatchObject({ pageId: source, pageTitle: "Recherche", blockId: "blk-d", path: [0] });
    const item = found[1];
    expect(item).toMatchObject({ blockId: null, path: [1, 0], type: "listItem" });

    const anchored = await alice.post("/api/blocks/anchor", { pageId: item.pageId, path: item.path, type: item.type });
    expect(anchored.statusCode, anchored.body).toBe(200);
    const { blockId } = anchored.json();
    expect(blockId).toBeTruthy();
    // Its own id, once it has one; the preview shows its text.
    expect((await alice.post("/api/blocks/anchor", { pageId: item.pageId, path: item.path, type: item.type })).json().blockId).toBe(blockId);
    expect((await preview(alice, blockId, source)).json().block.text).toBe("Les abeilles butinent");
    expect((await alice.post("/api/blocks/anchor", { pageId: source, path: [9], type: "paragraph" })).statusCode).toBe(409);
    expect((await alice.post("/api/blocks/anchor", { pageId: secret, path: [0], type: "paragraph" })).statusCode).toBe(404);

    // Without words: the blocks of the page given.
    expect((await alice.get(`/api/blocks/search?page=${source}`)).json().blocks).toHaveLength(3);
    expect((await boris.get(`/api/blocks/search?q=secr`)).json().blocks[0]).toMatchObject({ blockId: "blk-x" });
  });

  it("in a synced block, are counted with their rank in its content, to go to them", async () => {
    const source = await boris.createPage(ws, "Recherche");
    const host = await boris.createPage(ws, "Hôte");
    await write(source, [para("Les abeilles", "blk-y")]);
    const syncedId = (
      await boris.post(`/api/pages/${host}/synced-blocks`, { content: [{ type: "paragraph", content: [text("Voir "), ref("blk-y", source)] }] })
    ).json().id as string;
    await write(host, [
      { type: "paragraph", content: [ref("blk-y", source)] },
      { type: "syncedBlock", attrs: { sourceId: syncedId } },
    ]);
    const list = (await boris.get(`/api/pages/${source}/block-references`)).json().blocks["blk-y"];
    expect(list).toHaveLength(2);
    expect(list).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: host, index: 0, synced: syncedId }), expect.objectContaining({ id: host, index: 0 })]),
    );
    expect(list.filter((c: { synced?: string }) => !c.synced)).toHaveLength(1);
  });

  it("show nothing to someone who can't read the block's page", async () => {
    const secret = await boris.createPage(ws, "Secrète");
    const shared = await boris.createPage(ws, "Partagée");
    await write(secret, [para("Code du coffre : 1234", "blk-s")]);
    await write(shared, [{ type: "paragraph", content: [text("voir "), ref("blk-s", secret)] }]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${shared}/shares`, { userId: await alice.id(), role: "viewer" });
    const res = await preview(alice, "blk-s", secret);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain("1234");
    // Nor in the page's text, search or Markdown.
    const md = (await alice.get(`/api/pages/${shared}/content`)).json().markdown as string;
    expect(md).not.toContain("1234");
    expect(md).toContain(`#block-blk-s`);
  });

  it("keep only their block and page ids when sent through the API", async () => {
    const page = await boris.createPage(ws, "A");
    await write(page, [{ type: "paragraph", content: [{ type: "blockMention", attrs: { target: "blk-1", pageId: page, text: "<b>x</b>" } }] }]);
    const content = (await boris.get(`/api/pages/${page}/content`)).json().content;
    expect(content.content[0].content[0].attrs).toEqual({ target: "blk-1", pageId: page });
  });

  it("show nothing of the block on a public link", async () => {
    const page = await boris.createPage(ws, "Publique");
    const secret = await boris.createPage(ws, "Secrète");
    await write(secret, [para("privé", "blk-p")]);
    await write(page, [{ type: "paragraph", content: [ref("blk-p", secret)] }]);
    const link = (await boris.put(`/api/pages/${page}/public-link`, {})).json().link;
    const pub = new Client(app);
    const content = (await pub.get(`/api/public/${link.token}/pages/${page}`)).json().page.content;
    expect(content.content[0].content[0].attrs).toEqual({ target: "blk-p", pageId: null });
    expect((await pub.get(`/api/blocks/blk-p/preview?page=${secret}`)).statusCode).toBe(401);
  });
});

describe("blocks cited elsewhere", () => {
  it("list, for each cited block of a page, the pages that cite it, readable by the user", async () => {
    const source = await boris.createPage(ws, "Source");
    const a = await boris.createPage(ws, "Notes A");
    const b = await boris.createPage(ws, "Notes B");
    const hidden = await boris.createPage(ws, "Cachée");
    await write(source, [para("Idée 1", "blk-1"), para("Idée 2", "blk-2"), para("Seule", "blk-3")]);
    await write(a, [{ type: "paragraph", content: [text("cf. "), ref("blk-1", source)] }]);
    // A text link to the block counts too.
    await write(b, [
      {
        type: "paragraph",
        content: [{ type: "text", text: "l'idée", marks: [{ type: "link", attrs: { href: `http://localhost:3000/page/${source}#block-blk-1` } }] }],
      },
      { type: "paragraph", content: [ref("blk-2", source)] },
    ]);
    await write(hidden, [{ type: "paragraph", content: [ref("blk-2", source)] }]);

    const blocks = (await boris.get(`/api/pages/${source}/block-references`)).json().blocks as Record<string, { title: string; excerpt: string }[]>;
    expect(Object.keys(blocks).sort()).toEqual(["blk-1", "blk-2"]);
    expect(blocks["blk-1"]!.map((p) => p.title).sort()).toEqual(["Notes A", "Notes B"]);
    expect(blocks["blk-1"]!.find((p) => p.title === "Notes A")!.excerpt).toBe("cf.");
    expect(blocks["blk-2"]!.map((p) => p.title).sort()).toEqual(["Cachée", "Notes B"]);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    for (const id of [source, a, b]) await boris.put(`/api/pages/${id}/shares`, { userId: await alice.id(), role: "viewer" });
    const seen = (await alice.get(`/api/pages/${source}/block-references`)).json().blocks as Record<string, { title: string }[]>;
    expect(seen["blk-2"]!.map((p) => p.title)).toEqual(["Notes B"]);
  });

  it("count each citation, with its rank in the page to go to it", async () => {
    const source = await boris.createPage(ws, "Source");
    const notes = await boris.createPage(ws, "Notes");
    await write(source, [para("Idée", "blk-1")]);
    const link = (t: string) => ({ type: "text", text: t, marks: [{ type: "link", attrs: { href: `http://localhost:3000/page/${source}#block-blk-1` } }] });
    const bold = (t: string) => ({ ...link(t), marks: [...link(t).marks, { type: "bold" }] });
    await write(notes, [
      { type: "paragraph", content: [text("un "), ref("blk-1", source)] },
      // A link over two pieces of text counts once.
      { type: "paragraph", content: [link("deux "), bold("fois")] },
      { type: "paragraph", content: [text("trois "), ref("blk-1", source)] },
    ]);
    const blocks = (await boris.get(`/api/pages/${source}/block-references`)).json().blocks as Record<
      string,
      { title: string; excerpt: string; index: number }[]
    >;
    expect(blocks["blk-1"]!.map((c) => [c.title, c.index, c.excerpt])).toEqual([
      ["Notes", 0, "un"],
      ["Notes", 1, "deux fois"],
      ["Notes", 2, "trois"],
    ]);
    const { blockCitations, blockPlaces } = await import("../src/db/schema.js");
    expect(app.db.select().from(blockCitations).all()).toEqual([{ pageId: notes, targetId: "blk-1", count: 3 }]);
    expect(app.db.select().from(blockPlaces).all()).toEqual([{ blockId: "blk-1", pageId: source }]);
    await write(notes, [para("plus rien")]);
    expect((await boris.get(`/api/pages/${source}/block-references`)).json().blocks).toEqual({});
  });
});

describe("old links to a moved block", () => {
  const moveAway = async (from: string, to: string) => {
    await boris.post(`/api/pages/${to}/content`, { content: { type: "doc", content: [para("Idée", "blk-m")] }, movedFrom: from });
    await write(from, [para("vide")]);
  };
  const place = (c: Client, hint: string) => c.get(`/api/blocks/blk-m/place?page=${hint}`);

  it("still lead to it when its first page is in the trash, or deleted for good", async () => {
    const first = await boris.createPage(ws, "Première");
    const now = await boris.createPage(ws, "Maintenant");
    await write(first, [para("Idée", "blk-m")]);
    await moveAway(first, now);
    await boris.delete(`/api/pages/${first}`);
    expect((await place(boris, first)).json()).toEqual({ pageId: now, blockId: "blk-m" });
    const { pages } = await import("../src/db/schema.js");
    const { eq } = await import("drizzle-orm");
    app.db.delete(pages).where(eq(pages.id, first)).run();
    expect((await place(boris, first)).json()).toEqual({ pageId: now, blockId: "blk-m" });
  });

  it("lead to it for someone who can't read its first page but can read the one it is in now", async () => {
    const first = await boris.createPage(ws, "Privée");
    const now = await boris.createPage(ws, "Partagée");
    await write(first, [para("Idée", "blk-m")]);
    await moveAway(first, now);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await place(alice, first)).statusCode).toBe(404);
    await boris.put(`/api/pages/${now}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await place(alice, first)).json()).toEqual({ pageId: now, blockId: "blk-m" });
    // Its preview too; its first page's title is never told.
    expect((await alice.get(`/api/blocks/blk-m/preview?page=${first}`)).json().block.pageTitle).toBe("Partagée");
  });

  it("say nothing when the block itself is in the trash", async () => {
    const first = await boris.createPage(ws, "A");
    await write(first, [para("Idée", "blk-m")]);
    await boris.delete(`/api/pages/${first}`);
    expect((await place(boris, first)).statusCode).toBe(404);
  });
});
