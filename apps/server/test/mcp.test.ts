import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq } from "drizzle-orm";
import { apiTokens, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let personal: string;
let team: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});

afterEach(async () => {
  await app.close();
});

async function token(workspaceIds: string[], readOnly: boolean) {
  return (await boris.post("/api/tokens", { name: "Claude", workspaceIds, readOnly, expiresInDays: null })).json().token as string;
}

async function connect(bearer: string) {
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
  return client;
}

const call = async (client: McpClient, name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { error: res.isError ?? false, text: res.content[0]!.text, json: () => JSON.parse(res.content[0]!.text) };
};

describe("MCP server", () => {
  it("refuses requests without a valid token, pointing to OAuth discovery", async () => {
    const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe('Bearer resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/mcp"');
    const bad = await fetch(`${base}/mcp`, { method: "POST", headers: { authorization: "Bearer nt_nope" }, body: "{}" });
    expect(bad.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("tells who the connection acts as (#147)", async () => {
    const client = await connect(await token([personal], true));
    const me = (await boris.get("/api/auth/me")).json().user;
    const who = (await call(client, "whoami")).json();
    expect(who).toMatchObject({ id: me.id, name: "Boris", role: "admin", connection: { name: "Claude", spaceIds: [personal], readOnly: true } });
    const page = (await boris.post("/api/pages", { workspaceId: personal, parentId: null, title: "Mine" })).json().page;
    const found = (await call(client, "search", { author_id: who.id })).json();
    expect(found.map((r: { id: string }) => r.id)).toContain(page.id);
  });

  it("gives read-only tokens the reading tools only", async () => {
    const client = await connect(await token([personal], true));
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["search", "list_spaces", "list_pages", "read_page", "list_databases", "get_database", "query_database"]));
    expect(names).not.toContain("create_page");
    const full = await connect(await token([personal], false));
    expect((await full.listTools()).tools.map((t) => t.name)).toEqual(expect.arrayContaining(["create_page", "append_to_page", "add_database_row"]));
  });

  it("changes a page's settings and lists them (#146)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Large", fullWidth: true })).json();
    const other = (await call(client, "create_page", { spaceId: personal, title: "Étroite" })).json();
    expect((await call(client, "update_page", { pageId: other.id, font: "serif", fullWidth: true })).error).toBe(false);
    const detail = (await boris.get(`/api/pages/${other.id}`)).json().page;
    expect(detail).toMatchObject({ title: "Étroite", font: "serif", fullWidth: true });
    const listed = (await call(client, "list_pages", { spaceId: personal })).json();
    expect(listed.find((p: { id: string }) => p.id === page.id)).toMatchObject({ fullWidth: true });
  });

  it("lists, creates, reads and writes pages within the token's spaces", async () => {
    await boris.createPage(team, "Hors de portée");
    const client = await connect(await token([personal], false));
    const spaces = (await call(client, "list_spaces")).json();
    expect(spaces).toEqual([{ id: personal, name: "Personal space", kind: "personal", role: "owner" }]);
    expect((await call(client, "list_pages", { spaceId: team })).error).toBe(true);

    const created = (await call(client, "create_page", { spaceId: personal, title: "Courses", markdown: "- [ ] Pain\n- [ ] Lait" })).json();
    await call(client, "append_to_page", { pageId: created.id, markdown: "Penser au **fromage**." });
    const read = await call(client, "read_page", { pageId: created.id });
    expect(read.text).toContain('"title": "Courses"');
    expect(read.text).toContain("- [ ] Pain");
    expect(read.text).toContain("Penser au **fromage**.");
    expect((await call(client, "list_pages", { spaceId: personal })).json().map((p: { title: string }) => p.title)).toContain("Courses");

    await call(client, "replace_page_content", { pageId: created.id, markdown: "# Liste\nTout est acheté." });
    expect((await boris.get(`/api/pages/${created.id}/content`)).json().markdown).toBe("# Liste\n\nTout est acheté.");

    // The versions it wrote are marked with the token's name; the activity log lists what it did.
    const versions = (await boris.get(`/api/pages/${created.id}/history`)).json().versions;
    expect(versions[0]).toMatchObject({ agent: "Claude", authors: [{ name: "Boris" }] });
    const activity = (await boris.get("/api/tokens/activity")).json().activity;
    expect(activity.map((a: { action: string }) => a.action)).toEqual(["content.replace", "content.append", "page.create"]);
    expect(activity[0]).toMatchObject({ agent: "Claude", pageId: created.id, pageTitle: "Courses" });
  });

  it("writes callouts, toggles and highlights, as Markdown or as the editor's JSON (#145)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Riche", markdown: "> [!note] À lire\n\nDu ==surligné==." })).json();
    const doc = JSON.parse((await call(client, "read_page", { pageId: page.id, format: "json" })).text.split("\n\n").slice(1).join("\n\n"));
    expect(doc.content.map((b: { type: string }) => b.type)).toEqual(["callout", "paragraph"]);
    const toggle = {
      type: "doc",
      content: [{ type: "details", content: [{ type: "detailsSummary", content: [{ type: "text", text: "Plus" }] }, { type: "detailsContent", content: [{ type: "paragraph" }] }] }],
    };
    expect((await call(client, "append_to_page", { pageId: page.id, content: toggle })).error).toBe(false);
    expect((await call(client, "read_page", { pageId: page.id })).text).toContain("<summary>Plus</summary>");
    const none = await call(client, "replace_page_content", { pageId: page.id });
    expect(none.error).toBe(true);
  });

  it("finds blocks and cites them, as references that show the block's text (#149)", async () => {
    const client = await connect(await token([personal], false));
    const source = (await call(client, "create_page", { spaceId: personal, title: "Recherche", markdown: "Les abeilles dansent.\n\n- Les fourmis marchent" })).json();
    const notes = (await call(client, "create_page", { spaceId: personal, title: "Notes" })).json();
    const found = (await call(client, "find_blocks", { query: "fourmis" })).json();
    expect(found).toEqual([expect.objectContaining({ pageId: source.id, text: "Les fourmis marchent", blockId: null, path: [1, 0], type: "listItem" })]);
    const cited = await call(client, "add_block_reference", { pageId: notes.id, blockPageId: source.id, path: found[0].path, type: found[0].type, text: "Voir" });
    expect(cited.error, cited.text).toBe(false);
    const { blockId } = cited.json();
    const doc = (await boris.get(`/api/pages/${notes.id}/content`)).json().content;
    expect(JSON.stringify(doc)).toContain(`{"type":"blockMention","attrs":{"target":"${blockId}","pageId":"${source.id}"}}`);
    expect((await boris.get(`/api/blocks/${blockId}/preview?page=${source.id}`)).json().block.text).toBe("Les fourmis marchent");
    // Cited again by its id, now that it has one; in Markdown, a reference is a link whose text starts with "↗".
    expect((await call(client, "find_blocks", { query: "fourmis" })).json()[0].blockId).toBe(blockId);
    await call(client, "append_to_page", { pageId: notes.id, markdown: `[↗ fourmis](http://localhost:3000/page/${source.id}#block-${blockId})` });
    const refs = (await boris.get(`/api/pages/${source.id}/block-references`)).json().blocks[blockId];
    expect(refs.reduce((n: number, c: { count?: number }) => n + (c.count ?? 1), 0) >= 2 || refs.length >= 2).toBe(true);
  });

  it("creates, fills and queries databases by column and option names", async () => {
    const client = await connect(await token([personal], false));
    const db = (
      await call(client, "create_database", {
        spaceId: personal,
        title: "Tâches",
        columns: [
          { name: "Statut", type: "select", options: ["À faire", "Fait"] },
          { name: "Échéance", type: "date" },
        ],
      })
    ).json();
    expect(db.columns.map((c: { name: string }) => c.name)).toEqual(["Nom", "Statut", "Échéance"]);
    const row = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Filtre", Statut: "À faire" }, markdown: "Réf. F-12" })).json();
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Pneus", Statut: "Fait" } });
    await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Échéance: { start: "2026-11-15" } } });

    const open = (await call(client, "query_database", { databaseId: db.id, filters: [{ column: "Statut", operator: "is", value: "À faire" }] })).json();
    expect(open.total).toBe(1);
    expect(open.rows[0]).toMatchObject({ id: row.id, title: "Filtre", values: { Nom: "Filtre", Statut: "À faire", Échéance: { start: "2026-11-15" } } });

    const page = await call(client, "read_page", { pageId: row.id });
    expect(page.text).toContain('"Statut": "À faire"');
    expect(page.text).toContain("Réf. F-12");
    expect((await call(client, "get_database", { databaseId: db.id })).json()).toMatchObject({ rowCount: 2 });
  });

  it("reads the values of a row past the first thousand (#148)", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Pièces", columns: [{ name: "Réf", type: "text" }] })).json();
    const ref = db.columns.find((c: { name: string }) => c.name === "Réf").id as string;
    const { id: userId } = (await boris.get("/api/auth/me")).json().user;
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      id: randomUUID(),
      kind: "row" as const,
      workspaceId: personal,
      parentId: db.id as string,
      title: `Pièce ${i}`,
      props: { [ref]: `R-${i}` },
      position: i,
      createdBy: userId as string,
    }));
    for (let i = 0; i < rows.length; i += 200) app.db.insert(pages).values(rows.slice(i, i + 200)).run();
    const last = await call(client, "read_page", { pageId: rows[1000]!.id });
    expect(last.text).toContain('"Réf": "R-1000"');
  });

  it("attaches files to a page and shows them at its end (#153)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Pièces", markdown: "Début." })).json();
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

    // An image sent as a data: URL keeps its type, and shows as an image.
    const image = await call(client, "attach_file", {
      pageId: page.id,
      filename: "capture d'écran.png",
      content: `data:image/png;base64,${png.toString("base64")}`,
    });
    expect(image.error, image.text).toBe(false);
    const a = image.json();
    expect(a).toMatchObject({ filename: "capture d'écran.png", mimeType: "image/png", size: png.length, shown: true });
    expect(a.url).toBe(`/api/attachments/${a.id}`);
    expect(a.markdown).toBe(`![capture d'écran.png](${a.url})`);
    const file = await boris.get(a.url);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(png)).toBe(true);

    // A PDF in plain base64, its type guessed from its name: a file block. A sound: a player.
    const pdf = (
      await call(client, "attach_file", { pageId: page.id, filename: "facture.pdf", content: Buffer.from("%PDF-1.4 test").toString("base64") })
    ).json();
    expect(pdf).toMatchObject({ mimeType: "application/pdf", markdown: `[facture.pdf](${pdf.url})` });
    const audio = (await call(client, "attach_file", { pageId: page.id, filename: "note", mimeType: "audio/mpeg", content: "SUQzBAAAAAAA" })).json();
    expect(audio.mimeType).toBe("audio/mpeg");
    const blocks = (await boris.get(`/api/pages/${page.id}/content`)).json().content.content;
    expect(blocks.map((b: { type: string }) => b.type)).toEqual(["paragraph", "image", "fileAttachment", "audio"]);
    expect(blocks[1].attrs.src).toBe(a.url);
    expect(blocks[2].attrs).toMatchObject({ url: pdf.url, name: "facture.pdf", mimeType: "application/pdf" });

    // Uploaded only, to place it with the writing tools.
    const hidden = (await call(client, "attach_file", { pageId: page.id, filename: "b.png", content: png.toString("base64"), show: false })).json();
    expect(hidden.shown).toBe(false);
    await call(client, "append_to_page", { pageId: page.id, markdown: hidden.markdown });
    expect((await boris.get(`/api/pages/${page.id}/content`)).json().content.content.at(-1)).toMatchObject({ type: "image", attrs: { src: hidden.url } });
  });

  it("refuses files it can't attach (#153)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Verrouillée" })).json();
    const bad = await call(client, "attach_file", { pageId: page.id, filename: "a.txt", content: "pas du base64 !" });
    expect(bad.error).toBe(true);
    expect(bad.text).toContain("base64");

    await boris.patch(`/api/pages/${page.id}`, { locked: true });
    const locked = await call(client, "attach_file", { pageId: page.id, filename: "a.txt", content: "aGVsbG8=" });
    expect(locked.error).toBe(true);
    expect(locked.text).toContain("locked");

    // Read-only connections don't get the tool; the REST route refuses their uploads anyway.
    const reader = await connect(await token([personal], true));
    expect((await reader.listTools()).tools.map((t) => t.name)).not.toContain("attach_file");
  });

  it("honours the server's upload size limit (#153)", async () => {
    await app.close();
    app = await makeApp(undefined, { MAX_UPLOAD_MB: "1" });
    boris = await setupAdmin(app);
    personal = await boris.personalWorkspace();
    base = await app.listen({ port: 0, host: "127.0.0.1" });
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Gros" })).json();
    const big = await call(client, "attach_file", { pageId: page.id, filename: "big.bin", content: Buffer.alloc(1024 * 1024 + 10).toString("base64") });
    expect(big.error).toBe(true);
    expect(big.text).toMatch(/1 MB|1 Mo/);
    expect((await boris.get(`/api/pages/${page.id}/content`)).json().content.content ?? []).not.toContainEqual(
      expect.objectContaining({ type: "fileAttachment" }),
    );
    const ok = await call(client, "attach_file", { pageId: page.id, filename: "ok.bin", content: Buffer.alloc(900 * 1024).toString("base64") });
    expect(ok.error, ok.text).toBe(false);
  });

  it("lists the trash and restores a trashed page with its subpages (#154)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Notes" })).json();
    const child = (await call(client, "create_page", { spaceId: personal, parentId: page.id, title: "Child" })).json();
    expect((await call(client, "list_trash", { spaceId: personal })).json()).toEqual([]);
    await call(client, "trash_page", { pageId: page.id });
    const trash = (await call(client, "list_trash", { spaceId: personal })).json();
    expect(trash).toEqual([expect.objectContaining({ id: page.id, title: "Notes", trashedAt: expect.any(String) })]);
    expect((await call(client, "restore_page", { pageId: page.id })).json()).toEqual({ ok: true, restored: true });
    expect((await call(client, "list_trash", { spaceId: personal })).json()).toEqual([]);
    const listed = (await call(client, "list_pages", { spaceId: personal })).json().map((p: { id: string }) => p.id);
    expect(listed).toEqual(expect.arrayContaining([page.id, child.id]));
    const again = await call(client, "restore_page", { pageId: page.id });
    expect(again.error).toBe(true);
    // Read-only connections can't restore; another space's trash shows nothing.
    const reader = await connect(await token([personal], true));
    expect((await reader.listTools()).tools.map((t) => t.name)).not.toContain("restore_page");
    const other = (await boris.post("/api/pages", { workspaceId: team, parentId: null, title: "Elsewhere" })).json().page;
    await boris.delete(`/api/pages/${other.id}`);
    expect((await call(client, "list_trash", { spaceId: team })).json()).toEqual([]);
    expect((await call(client, "restore_page", { pageId: other.id })).error).toBe(true);
  });

  it("reads a page's history and puts an earlier version back, keeping the current one (#154)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Plan", markdown: "First draft" })).json();
    await call(client, "replace_page_content", { pageId: page.id, markdown: "Rewritten by mistake" });
    const history = (await call(client, "list_page_history", { pageId: page.id })).json();
    expect(history.total).toBeGreaterThanOrEqual(2);
    expect(history.versions[0]).toMatchObject({ agent: "Claude", title: "Plan" });
    const older = await Promise.all(
      history.versions.map(async (v: { id: string }) => ({ id: v.id, text: (await call(client, "read_page", { pageId: page.id, versionId: v.id })).text })),
    );
    const draft = older.find((v) => v.text.includes("First draft") && !v.text.includes("Rewritten"));
    expect(draft, JSON.stringify(older)).toBeDefined();
    expect(JSON.parse(draft!.text.split("\n\n")[0]!)).toMatchObject({ id: page.id, versionId: draft!.id, versionCreatedAt: expect.any(String) });
    expect((await call(client, "restore_page_version", { pageId: page.id, versionId: draft!.id })).error).toBe(false);
    expect((await call(client, "read_page", { pageId: page.id })).text).toContain("First draft");
    const after = (await call(client, "list_page_history", { pageId: page.id })).json();
    expect(after.versions[0]).toMatchObject({ agent: "Claude", restoredFrom: expect.any(String) });
    // The rewrite is still there, to undo the restore.
    const texts = await Promise.all(after.versions.map(async (v: { id: string }) => (await call(client, "read_page", { pageId: page.id, versionId: v.id })).text));
    expect(texts.some((t) => t.includes("Rewritten by mistake"))).toBe(true);
    expect((await call(client, "restore_page_version", { pageId: page.id, versionId: "nope" })).error).toBe(true);
  });

  it("reads a page's comments, replies marked as the agent's, and resolves only when asked to (#154)", async () => {
    const client = await connect(await token([personal], false));
    const page = (await call(client, "create_page", { spaceId: personal, title: "Spec", markdown: "Draft" })).json();
    expect((await call(client, "list_comments", { pageId: page.id })).json()).toEqual({ open: 0, resolved: 0, threads: [] });
    // Boris leaves a review in the app; the agent reads it.
    const review = (await boris.post(`/api/pages/${page.id}/comments`, { body: "Add a summary" })).json().thread;
    const listed = (await call(client, "list_comments", { pageId: page.id })).json();
    expect(listed.threads).toEqual([
      { id: review.id, comments: [expect.objectContaining({ author: "Boris", text: "Add a summary", at: expect.any(String) })] },
    ]);
    expect(listed.threads[0].comments[0].agent).toBeUndefined();
    // It replies in the thread and starts another one: both marked as written by the token, not by Boris.
    const reply = (await call(client, "add_comment", { threadId: review.id, text: "Done: a summary opens the page." })).json();
    expect(reply).toMatchObject({ ok: true, threadId: review.id, commentId: expect.any(String) });
    const own = (await call(client, "add_comment", { pageId: page.id, text: "Should the dates be in UTC?" })).json();
    expect(own.threadId).not.toBe(review.id);
    const threads = (await boris.get(`/api/pages/${page.id}/comments`)).json().threads;
    const first = threads.find((th: { id: string }) => th.id === review.id);
    expect(first.comments.map((c: { authorName: string; agent: string | null }) => [c.authorName, c.agent])).toEqual([
      ["Boris", null],
      ["Boris", "Claude"],
    ]);
    expect((await call(client, "add_comment", { text: "Nowhere" })).error).toBe(true);
    expect((await call(client, "add_comment", { pageId: page.id, threadId: review.id, text: "Both" })).error).toBe(true);
    // Resolved when asked: hidden from the list unless asked for, marked with the agent's name, and opened again by a reply.
    expect((await call(client, "resolve_comment", { threadId: review.id })).json()).toEqual({ ok: true, threadId: review.id, resolved: true });
    const open = (await call(client, "list_comments", { pageId: page.id })).json();
    expect(open).toMatchObject({ open: 1, resolved: 1 });
    expect(open.threads.map((th: { id: string }) => th.id)).toEqual([own.threadId]);
    const all = (await call(client, "list_comments", { pageId: page.id, includeResolved: true })).json();
    expect(all.threads.find((th: { id: string }) => th.id === review.id).resolved).toMatchObject({ by: "Boris", agent: "Claude" });
    expect((await boris.get(`/api/pages/${page.id}/comments`)).json().threads.find((th: { id: string }) => th.id === review.id)).toMatchObject({
      resolvedByName: "Boris",
      resolvedByAgent: "Claude",
    });
    await call(client, "add_comment", { threadId: review.id, text: "One more thing" });
    expect((await call(client, "list_comments", { pageId: page.id })).json().open).toBe(2);
    // Resolved in the app, by Boris himself: no agent named.
    await boris.post(`/api/comments/threads/${review.id}/resolve`, { resolved: true });
    expect((await boris.get(`/api/pages/${page.id}/comments`)).json().threads.find((th: { id: string }) => th.id === review.id).resolvedByAgent).toBeNull();
    // Read-only connections read comments but can't write them.
    const reader = await connect(await token([personal], true));
    const names = (await reader.listTools()).tools.map((t) => t.name);
    expect(names).toContain("list_comments");
    expect(names).not.toContain("add_comment");
    expect(names).not.toContain("resolve_comment");
  });

  it("adds and renames columns and options without touching the other values (#155)", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Suivi", columns: [{ name: "Priorité", type: "select", options: ["Basse", "Haute"] }] })).json();
    const row = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Devis", Priorité: "Haute" } })).json();

    const status = (await call(client, "add_column", { databaseId: db.id, name: "Statut", type: "status" })).json();
    expect(status.column).toMatchObject({ name: "Statut", type: "status", options: ["Pas commencé", "En cours", "Terminé"] });
    const tags = (await call(client, "add_column", { databaseId: db.id, name: "Tags", type: "multi_select", options: ["Client", { name: "Urgent", color: "red" }] })).json();
    expect(tags.column.options).toEqual(["Client", "Urgent"]);
    expect((await call(client, "add_column", { databaseId: db.id, name: "statut", type: "text" })).text).toMatch(/already a column "Statut"/);
    expect((await call(client, "add_column", { databaseId: db.id, name: "Note", type: "text", options: ["x"] })).error).toBe(true);

    // Renaming an option and adding one keep the cells that use the others.
    const changed = await call(client, "update_column", {
      databaseId: db.id,
      column: "priorité",
      name: "Importance",
      renameOptions: { Haute: "Élevée" },
      addOptions: ["Moyenne"],
      optionColors: { Basse: "green" },
      description: "Pour trier",
    });
    expect(changed.error).toBe(false);
    expect(changed.json().column).toMatchObject({ name: "Importance", options: ["Basse", "Élevée", "Moyenne"] });
    const read = (await call(client, "query_database", { databaseId: db.id })).json();
    expect(read.rows[0].values).toMatchObject({ Importance: "Élevée" });
    const prop = (await boris.get(`/api/databases/${db.id}`)).json().database.properties.find((p: { name: string }) => p.name === "Importance");
    expect(prop.config).toMatchObject({ description: "Pour trier" });
    expect(prop.config.options.find((o: { name: string }) => o.name === "Basse").color).toBe("green");

    expect((await call(client, "update_column", { databaseId: db.id, column: "Importance", renameOptions: { Nope: "X" } })).text).toMatch(/no option "Nope"/);
    expect((await call(client, "update_column", { databaseId: db.id, column: "Importance", addOptions: ["basse"] })).text).toMatch(/already an option/);
    expect((await call(client, "update_column", { databaseId: db.id, column: "Inconnue", name: "X" })).text).toMatch(/No column "Inconnue"/);
    await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Statut: "En cours" } });
    expect((await call(client, "query_database", { databaseId: db.id })).json().rows[0].values).toMatchObject({ Importance: "Élevée", Statut: "En cours" });

    // A locked database keeps its columns.
    await boris.patch(`/api/pages/${db.id}`, { locked: true });
    expect((await call(client, "get_database", { databaseId: db.id })).json().locked).toBe(true);
    expect((await call(client, "add_column", { databaseId: db.id, name: "Plus", type: "text" })).error).toBe(true);
  });

  it("creates, changes and deletes views by column and option names (#155)", async () => {
    const client = await connect(await token([personal], false));
    const db = (
      await call(client, "create_database", {
        spaceId: personal,
        title: "Projets",
        columns: [
          { name: "Projet", type: "select", options: ["Alpha", "Beta"] },
          { name: "Échéance", type: "date" },
          { name: "Notes", type: "text" },
        ],
      })
    ).json();
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "A1", Projet: "Alpha", Échéance: { start: "2026-12-02" } } });
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "B1", Projet: "Beta" } });
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "A2", Projet: "Alpha", Échéance: { start: "2026-11-01" } } });

    const created = (
      await call(client, "create_view", {
        databaseId: db.id,
        name: "Alpha",
        filters: [{ column: "Projet", operator: "is", value: "alpha" }],
        sorts: [{ column: "Échéance", direction: "asc" }],
        hiddenColumns: ["Notes"],
      })
    ).json();
    expect(created.view).toMatchObject({
      name: "Alpha",
      type: "table",
      filters: [{ column: "Projet", operator: "is", value: "Alpha" }],
      sorts: [{ column: "Échéance", direction: "asc" }],
      hiddenColumns: ["Notes"],
    });
    const rows = (await call(client, "query_database", { databaseId: db.id, viewId: created.view.id })).json().rows;
    expect(rows.map((r: { title: string }) => r.title)).toEqual(["A2", "A1"]);

    const board = (await call(client, "create_view", { databaseId: db.id, name: "Tableau", type: "board", copyOf: created.view.id, groupBy: "Projet" })).json();
    expect(board.view).toMatchObject({ type: "board", groupBy: "Projet", filters: [{ column: "Projet", value: "Alpha" }] });

    const updated = (await call(client, "update_view", { databaseId: db.id, viewId: created.view.id, name: "Tout", filters: [], hiddenColumns: [] })).json();
    expect(updated.view).toEqual({ id: created.view.id, name: "Tout", type: "table", sorts: [{ column: "Échéance", direction: "asc" }] });
    expect((await call(client, "query_database", { databaseId: db.id, viewId: created.view.id })).json().total).toBe(3);

    // Mistakes are told, and leave no view behind.
    expect((await call(client, "create_view", { databaseId: db.id, name: "X", filters: [{ column: "Projet", operator: "is", value: "Gamma" }] })).text).toMatch(/no option "Gamma"/);
    expect((await call(client, "create_view", { databaseId: db.id, name: "X", filters: [{ column: "Notes", operator: "gt", value: 3 }] })).text).toMatch(/doesn't apply/);
    expect((await call(client, "update_view", { databaseId: db.id, viewId: created.view.id, dateColumn: "Notes" })).text).toMatch(/not a date column/);
    const views = (await call(client, "get_database", { databaseId: db.id })).json().views;
    expect(views.map((v: { name: string }) => v.name)).toHaveLength(3);

    for (const v of views.slice(1)) expect((await call(client, "delete_view", { databaseId: db.id, viewId: v.id })).error).toBe(false);
    expect((await call(client, "delete_view", { databaseId: db.id, viewId: views[0].id })).error).toBe(true);
    expect((await call(client, "query_database", { databaseId: db.id })).json().total).toBe(3);
  });

  it("reads and adds tabs showing another database", async () => {
    const client = await connect(await token([personal], false));
    const recipes = (await call(client, "create_database", { spaceId: personal, title: "Recettes" })).json();
    const stock = (await call(client, "create_database", { spaceId: personal, title: "Placard", columns: [{ name: "Rayon", type: "select", options: ["Sec", "Frais"] }] })).json();
    await call(client, "add_database_row", { databaseId: stock.id, values: { Nom: "Lait", Rayon: "Frais" } });
    await call(client, "add_database_row", { databaseId: stock.id, values: { Nom: "Farine", Rayon: "Sec" } });

    // Its settings name the other database's columns.
    const made = (await call(client, "create_view", { databaseId: recipes.id, name: "Frais", dataSource: stock.id, filters: [{ column: "Rayon", operator: "is", value: "Frais" }] })).json();
    expect(made.view).toMatchObject({ name: "Frais", dataSource: { databaseId: stock.id, title: "Placard" }, filters: [{ column: "Rayon", value: "Frais" }] });
    const views = (await call(client, "get_database", { databaseId: recipes.id })).json().views;
    expect(views[1]).toMatchObject({ id: made.view.id, dataSource: { databaseId: stock.id } });
    expect((await call(client, "query_database", { databaseId: stock.id, viewId: made.view.id })).json().total).toBe(1);

    const updated = (await call(client, "update_view", { databaseId: recipes.id, viewId: made.view.id, filters: [{ column: "Rayon", operator: "is", value: "Sec" }] })).json();
    expect(updated.view.filters).toEqual([{ column: "Rayon", operator: "is", value: "Sec" }]);
  });

  it("duplicates rows and places them (#155)", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Liste", columns: [{ name: "Qté", type: "number" }] })).json();
    const a = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "A", Qté: 1 } })).json();
    const b = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "B" } })).json();
    const first = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Premier" }, after: null })).json();
    const between = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Entre" }, after: a.id })).json();
    const copy = (await call(client, "duplicate_row", { databaseId: db.id, rowId: a.id })).json();
    expect(copy).toMatchObject({ title: "A", created: true });
    const order = async () => (await call(client, "query_database", { databaseId: db.id })).json().rows.map((r: { id: string }) => r.id);
    expect(await order()).toEqual([first.id, a.id, copy.id, between.id, b.id]);
    expect((await call(client, "move_database_row", { databaseId: db.id, rowId: first.id, after: b.id })).error).toBe(false);
    expect(await order()).toEqual([a.id, copy.id, between.id, b.id, first.id]);
    expect((await call(client, "query_database", { databaseId: db.id })).json().rows[1].values).toMatchObject({ Nom: "A", Qté: 1 });
  });

  it("deletes columns, changes types and removes options only once confirmed, saying what would be lost (#155)", async () => {
    const client = await connect(await token([personal], false));
    const db = (
      await call(client, "create_database", {
        spaceId: personal,
        title: "Stock",
        columns: [
          { name: "Catégorie", type: "select", options: ["Outils", "Pièces", "Divers"] },
          { name: "Qté", type: "text" },
          { name: "Vide", type: "text" },
        ],
      })
    ).json();
    const a = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Clé", Catégorie: "Outils", Qté: "12" } })).json();
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Joint", Catégorie: "Pièces", Qté: "beaucoup" } });
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Ruban", Catégorie: "Outils" } });
    const values = async () => (await call(client, "query_database", { databaseId: db.id })).json().rows.map((r: { values: Record<string, unknown> }) => r.values);

    // Removing an option that cells use: refused, with the count, until confirmed.
    const remove = await call(client, "update_column", { databaseId: db.id, column: "Catégorie", removeOptions: ["Outils"] });
    expect(remove.error).toBe(true);
    expect(remove.text).toMatch(/empty 2 cells of its 3 rows\. Nothing was changed/);
    expect((await values())[0]).toMatchObject({ Catégorie: "Outils" });
    // An option no cell uses goes at once.
    const unused = (await call(client, "update_column", { databaseId: db.id, column: "Catégorie", removeOptions: ["Divers"] })).json();
    expect(unused).toMatchObject({ cleared: 0, column: { options: ["Outils", "Pièces"] } });
    const confirmed = (await call(client, "update_column", { databaseId: db.id, column: "Catégorie", removeOptions: ["Outils"], confirm: true })).json();
    expect(confirmed).toMatchObject({ cleared: 2, column: { options: ["Pièces"] } });
    expect((await values()).map((v: Record<string, unknown>) => v.Catégorie ?? null)).toEqual([null, "Pièces", null]);

    // A type change says how many values it would empty or convert.
    const retype = await call(client, "update_column", { databaseId: db.id, column: "Qté", type: "number" });
    expect(retype.text).toMatch(/from text to number would empty 1 cell and change 1 of its 3 rows/);
    expect((await call(client, "update_column", { databaseId: db.id, column: "Qté", type: "number", addOptions: ["x"] })).text).toMatch(/type on its own/);
    expect((await call(client, "update_column", { databaseId: db.id, column: "Qté", type: "number", confirm: true })).json()).toMatchObject({
      cleared: 1,
      converted: 1,
      column: { type: "number" },
    });
    expect((await values())[0]).toMatchObject({ Qté: 12 });
    // An empty column changes type without asking.
    expect((await call(client, "update_column", { databaseId: db.id, column: "Vide", type: "checkbox" })).json()).toMatchObject({ cleared: 0, converted: 0 });

    // Deleting a column with values: refused until confirmed; an empty one goes at once.
    const del = await call(client, "delete_column", { databaseId: db.id, column: "Qté" });
    expect(del.text).toMatch(/erase its values in 1 of the 3 rows\. Nothing was deleted/);
    expect((await call(client, "delete_column", { databaseId: db.id, column: "Vide" })).json()).toMatchObject({ ok: true, deleted: "Vide", cleared: 0 });
    expect((await call(client, "delete_column", { databaseId: db.id, column: "Qté", confirm: true })).json()).toMatchObject({ deleted: "Qté", cleared: 1 });
    expect((await call(client, "get_database", { databaseId: db.id })).json().columns.map((c: { name: string }) => c.name)).toEqual(["Nom", "Catégorie"]);
    expect((await call(client, "delete_column", { databaseId: db.id, column: "Nom", confirm: true })).error).toBe(true);
    expect((await boris.get(`/api/pages/${a.id}`)).statusCode).toBe(200);
  });

  it("deletes a sub-items column with the one paired with it, saying so (#155)", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Arbre" })).json();
    await boris.put(`/api/databases/${db.id}/structure`, { subItems: true });
    const columns = (await call(client, "get_database", { databaseId: db.id })).json().columns.filter((c: { type: string }) => c.type === "relation");
    expect(columns).toHaveLength(2);
    const parent = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Parent" } })).json();
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Enfant", [columns[0].name]: [parent.id] } });
    const del = await call(client, "delete_column", { databaseId: db.id, column: columns[0].name });
    expect(del.text).toContain(`and the column "${columns[1].name}" paired with it`);
    expect((await call(client, "delete_column", { databaseId: db.id, column: columns[0].name, confirm: true })).json()).toMatchObject({ alsoDeleted: columns[1].name });
    expect((await call(client, "get_database", { databaseId: db.id })).json().columns.filter((c: { type: string }) => c.type === "relation")).toHaveLength(0);
  });

  it("reports API errors to the agent", async () => {
    const client = await connect(await token([personal], false));
    const res = await call(client, "read_page", { pageId: "nope" });
    expect(res.error).toBe(true);
    expect(res.text).toMatch(/introuvable|not found/i);
  });
});

describe("OAuth", () => {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirect = "https://claude.ai/api/mcp/auth_callback";

  const form = (body: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/api/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams(body).toString(),
    });

  async function authorize(readOnly: boolean) {
    const reg = await app.inject({
      method: "POST",
      url: "/api/oauth/register",
      headers: { origin: "https://claude.ai" },
      payload: { client_name: "Claude", redirect_uris: [redirect] },
    });
    expect(reg.statusCode, reg.body).toBe(201);
    const clientId = reg.json().client_id as string;
    const info = await boris.get(`/api/oauth/clients/${clientId}?redirect_uri=${encodeURIComponent(redirect)}`);
    expect(info.json()).toEqual({ name: "Claude", redirectHost: "claude.ai" });
    const res = await boris.post("/api/oauth/authorize", {
      clientId,
      redirectUri: redirect,
      codeChallenge: challenge,
      state: "xyz",
      workspaceIds: [personal],
      readOnly,
    });
    expect(res.statusCode, res.body).toBe(200);
    const url = new URL(res.json().redirectUrl);
    expect(url.origin + url.pathname).toBe(redirect);
    expect(url.searchParams.get("state")).toBe("xyz");
    return { clientId, code: url.searchParams.get("code")! };
  }

  it("publishes its metadata", async () => {
    const resource = (await app.inject("/.well-known/oauth-protected-resource/mcp")).json();
    expect(resource).toMatchObject({ resource: "http://localhost:3000/mcp", authorization_servers: ["http://localhost:3000"] });
    const server = (await app.inject("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({
      issuer: "http://localhost:3000",
      authorization_endpoint: "http://localhost:3000/oauth/authorize",
      token_endpoint: "http://localhost:3000/api/oauth/token",
      registration_endpoint: "http://localhost:3000/api/oauth/register",
      code_challenge_methods_supported: ["S256"],
    });
  });

  it("refuses redirect addresses that are not https or local", async () => {
    const res = await app.inject({ method: "POST", url: "/api/oauth/register", payload: { redirect_uris: ["http://evil.example.com/cb"] } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("invalid_redirect_uri");
  });

  it("exchanges a code (with PKCE) for tokens limited as the user chose, then renews them", async () => {
    const { clientId, code } = await authorize(true);
    expect(
      (await form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, code_verifier: "x".repeat(43) })).json().error,
    ).toBe("invalid_grant");
    // The code was spent by the failed attempt.
    const again = await authorize(true);
    const res = await form({ grant_type: "authorization_code", code: again.code, redirect_uri: redirect, client_id: again.clientId, code_verifier: verifier });
    expect(res.statusCode, res.body).toBe(200);
    const tokens = res.json();
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read" });
    expect(
      (await form({ grant_type: "authorization_code", code: again.code, redirect_uri: redirect, client_id: again.clientId, code_verifier: verifier }))
        .statusCode,
    ).toBe(400);

    const client = await connect(tokens.access_token);
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("create_page");
    expect((await call(client, "list_spaces")).json()).toHaveLength(1);

    const listed = (await boris.get("/api/tokens")).json().tokens;
    expect(listed).toEqual([expect.objectContaining({ name: "Claude", app: true, readOnly: true, workspaceIds: [personal] })]);

    const renewed = (await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: again.clientId })).json();
    expect(renewed.access_token).not.toBe(tokens.access_token);
    expect((await app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${tokens.access_token}` } })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${renewed.access_token}` } })).statusCode).toBe(200);
    expect((await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: again.clientId })).json().error).toBe("invalid_grant");

    // Revoking from "My account" disconnects the app.
    await boris.delete(`/api/tokens/${listed[0].id}`);
    expect((await form({ grant_type: "refresh_token", refresh_token: renewed.refresh_token, client_id: again.clientId })).statusCode).toBe(400);
  });

  it("forgets an app that hasn't used its access for 90 days", async () => {
    const { clientId, code } = await authorize(true);
    const tokens = (await form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, code_verifier: verifier })).json();
    const [listed] = (await boris.get("/api/tokens")).json().tokens;
    const idle = (days: number) => {
      const at = new Date(Date.now() - days * 86_400_000);
      app.db
        .update(apiTokens)
        .set({ createdAt: at, lastUsedAt: at, expiresAt: new Date(at.getTime() + 3600_000) })
        .where(eq(apiTokens.id, listed.id))
        .run();
    };
    idle(89);
    const renewed = await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId });
    expect(renewed.statusCode, renewed.body).toBe(200);
    idle(91);
    const late = await form({ grant_type: "refresh_token", refresh_token: renewed.json().refresh_token, client_id: clientId });
    expect(late.json().error).toBe("invalid_grant");
    expect((await boris.get("/api/tokens")).json().tokens).toEqual([]);
  });

  it("is not reachable with a token", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/oauth/authorize",
      headers: { authorization: `Bearer ${await token([personal], false)}` },
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });
});
