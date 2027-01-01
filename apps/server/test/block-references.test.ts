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
});
