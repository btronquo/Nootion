import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

const link = (pageId: string) => ({ type: "paragraph", content: [{ type: "pageLink", attrs: { pageId, title: "" } }] });

describe("all pages and the graph", () => {
  it("lists what each person can read, with the links between pages", async () => {
    const ws = await boris.personalWorkspace();
    const projets = await boris.createPage(ws, "Projets");
    const cuisine = await boris.createPage(ws, "Cuisine", projets);
    const devis = await boris.createPage(ws, "Devis");
    const secret = await boris.createPage(ws, "Journal");
    app.db
      .update(pages)
      .set({
        contentJson: {
          type: "doc",
          content: [
            link(devis),
            { type: "paragraph", content: [{ type: "text", text: "voir", marks: [{ type: "link", attrs: { href: `http://x/page/${secret}` } }] }] },
          ],
        },
      })
      .where(eq(pages.id, cuisine))
      .run();
    await boris.delete(`/api/pages/${devis}`);

    const all = (await boris.get("/api/pages/all")).json().pages;
    expect(all.map((p: { title: string }) => p.title).sort()).toEqual(["Cuisine", "Journal", "Projets"]);
    expect(all.find((p: { id: string }) => p.id === cuisine)).toMatchObject({ path: ["Projets"], createdByName: "Boris", workspaceName: null });

    const graph = (await boris.get("/api/pages/graph")).json();
    expect(graph.nodes).toHaveLength(3);
    expect(graph.links).toEqual(
      expect.arrayContaining([
        { source: projets, target: cuisine, kind: "child" },
        { source: cuisine, target: secret, kind: "link" },
      ]),
    );
    // The page in the trash isn't there, nor links to it.
    expect(graph.links).toHaveLength(2);

    // Alice only sees what is shared with her.
    await boris.put(`/api/pages/${projets}/shares`, { userId: await alice.id(), role: "viewer" });
    const hers = (await alice.get("/api/pages/graph")).json();
    expect(hers.nodes.map((n: { title: string }) => n.title).sort()).toEqual(["Cuisine", "Projets"]);
    expect(hers.links).toEqual([{ source: projets, target: cuisine, kind: "child" }]);
  });

  it("shows database rows when asked: under their database, with their subpages, mentions and relations", async () => {
    const ws = await boris.personalWorkspace();
    const create = async (title: string) => (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
    const clients = await create("Clients");
    const projets = await create("Projets");
    const titleOf = (d: { properties: { id: string }[] }) => d.properties[0]!.id;
    const relation = (
      await boris.post(`/api/databases/${projets.id}/properties`, { name: "Client", type: "relation", config: { databaseId: clients.id }, twoWay: true })
    ).json().property;
    const acme = (await boris.post(`/api/databases/${clients.id}/rows`, { values: { [titleOf(clients)]: "Acme" } })).json().row.id;
    const site = (await boris.post(`/api/databases/${projets.id}/rows`, { values: { [titleOf(projets)]: "Site", [relation.id]: [acme] } })).json().row.id;
    const notes = await boris.createPage(ws, "Notes", site);
    const journal = await boris.createPage(ws, "Journal");
    app.db
      .update(pages)
      .set({ contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "pageMention", attrs: { pageId: acme } }] }] } })
      .where(eq(pages.id, journal))
      .run();

    // Without asking, no rows, as before.
    const plain = (await boris.get("/api/pages/graph")).json();
    expect(plain.nodes.some((n: { kind: string }) => n.kind === "row")).toBe(false);

    const graph = (await boris.get("/api/pages/graph?rows=1")).json();
    expect(graph.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: acme, title: "Acme", kind: "row" }),
        expect.objectContaining({ id: site, title: "Site", kind: "row" }),
      ]),
    );
    expect(graph.links).toEqual(
      expect.arrayContaining([
        { source: clients.id, target: acme, kind: "child" },
        { source: projets.id, target: site, kind: "child" },
        { source: site, target: notes, kind: "child" },
        { source: journal, target: acme, kind: "link" },
      ]),
    );
    // The two-way relation is one line, not two.
    const joined = graph.links.filter(
      (l: { source: string; target: string }) => (l.source === site && l.target === acme) || (l.source === acme && l.target === site),
    );
    expect(joined).toEqual([expect.objectContaining({ kind: "link" })]);
    expect(graph.links).toHaveLength(5);

    // Alice, who can read nothing, sees no row.
    expect((await alice.get("/api/pages/graph?rows=1")).json().nodes).toEqual([]);
  });

  it("gives the tags of the rows, to filter the graph by, and keeps the local-graph setting of each person", async () => {
    const ws = await boris.personalWorkspace();
    const lectures = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Lectures" })).json().database;
    const genre = (
      await boris.post(`/api/databases/${lectures.id}/properties`, {
        name: "Genre",
        type: "multi_select",
        config: {
          options: [
            { id: "roman", name: "Roman", color: "blue" },
            { id: "essai", name: "Essai", color: "green" },
          ],
        },
      })
    ).json().property;
    const titre = lectures.properties[0]!.id;
    const dune = (await boris.post(`/api/databases/${lectures.id}/rows`, { values: { [titre]: "Dune", [genre.id]: ["roman"] } })).json().row.id;
    const sapiens = (await boris.post(`/api/databases/${lectures.id}/rows`, { values: { [titre]: "Sapiens" } })).json().row.id;

    // The tags are offered without the rows, which come with theirs.
    const plain = (await boris.get("/api/pages/graph")).json();
    expect(plain.tags).toEqual([
      {
        databaseId: lectures.id,
        databaseTitle: "Lectures",
        propertyId: genre.id,
        propertyName: "Genre",
        options: [
          { key: `${genre.id}:roman`, name: "Roman", color: "blue" },
          { key: `${genre.id}:essai`, name: "Essai", color: "green" },
        ],
      },
    ]);
    const graph = (await boris.get("/api/pages/graph?rows=1")).json();
    expect(graph.nodes.find((n: { id: string }) => n.id === dune).tags).toEqual([`${genre.id}:roman`]);
    expect(graph.nodes.find((n: { id: string }) => n.id === sapiens).tags).toBeUndefined();

    // "Local graph" is in the menus until turned off.
    expect((await boris.get("/api/auth/me")).json().user.localGraph).toBe(true);
    await boris.patch("/api/auth/me", { localGraph: false });
    expect((await boris.get("/api/auth/me")).json().user.localGraph).toBe(false);
    expect((await alice.get("/api/auth/me")).json().user.localGraph).toBe(true);
  });
});
