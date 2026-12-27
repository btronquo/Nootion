import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  space = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

interface Node {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string }[];
  content?: Node[];
}
const blocks = async (id: string) => (await boris.get(`/api/pages/${id}/content`)).json().content.content as Node[];
const newPage = async () => (await boris.post("/api/pages", { workspaceId: space, title: "P" })).json().page.id as string;

const RICH = [
  "> [!warning] Attention",
  "> Le four chauffe vite.",
  "",
  "> 💡 Une idée",
  "",
  "<details>",
  "<summary>Détails</summary>",
  "",
  "Caché",
  "",
  "</details>",
  "",
  "Du ==surligné==, du <u>souligné</u> et 50 %% de remise %% ici.",
].join("\n");

describe("Markdown sent through the API (#145)", () => {
  it("keeps callouts, toggles, highlights and underline", async () => {
    const id = await newPage();
    expect((await boris.put(`/api/pages/${id}/content`, { markdown: RICH })).statusCode).toBe(200);
    const doc = await blocks(id);
    expect(doc.map((b) => b.type)).toEqual(["callout", "callout", "details", "paragraph"]);
    expect(doc[0]!.attrs?.emoji).toBe("⚠️");
    expect(doc[1]!.attrs?.emoji).toBe("💡");
    expect(doc[2]!.content![0]).toMatchObject({ type: "detailsSummary", content: [{ text: "Détails" }] });
    const marks = doc[3]!.content!.map((n) => [n.text, n.marks?.map((m) => m.type) ?? []]);
    expect(marks).toContainEqual(["surligné", ["highlight"]]);
    expect(marks).toContainEqual(["souligné", ["underline"]]);
    // "%%" is plain text here, not a comment to leave out.
    expect(doc[3]!.content!.map((n) => n.text).join("")).toContain("50 %% de remise %% ici.");
  });

  it("reads back what Nootion exports", async () => {
    const id = await newPage();
    await boris.put(`/api/pages/${id}/content`, { markdown: RICH });
    const before = await blocks(id);
    const { markdown } = (await boris.get(`/api/pages/${id}/content`)).json();
    const copy = await newPage();
    await boris.put(`/api/pages/${copy}/content`, { markdown });
    expect((await blocks(copy)).map((b) => b.type)).toEqual(before.map((b) => b.type));
  });

  it("applies to new pages, rows and inbox notes, and rows take the editor's JSON too", async () => {
    const page = (await boris.post("/api/pages", { workspaceId: space, title: "Q", markdown: "> [!tip] Astuce" })).json().page.id;
    expect((await blocks(page))[0]!.type).toBe("callout");
    const db = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "T" })).json().database;
    const row = (await boris.post(`/api/databases/${db.id}/rows`, { values: {}, markdown: "==vu==" })).json().row;
    expect((await blocks(row.id))[0]!.content![0]!.marks![0]!.type).toBe("highlight");
    const callout = { type: "doc", content: [{ type: "callout", attrs: { emoji: "🔥" }, content: [{ type: "paragraph", content: [{ type: "text", text: "Chaud" }] }] }] };
    const json = (await boris.post(`/api/databases/${db.id}/rows`, { values: {}, content: callout })).json().row;
    expect((await blocks(json.id))[0]).toMatchObject({ type: "callout", attrs: { emoji: "🔥" } });
    const bad = await boris.post(`/api/databases/${db.id}/rows`, { values: {}, content: { type: "doc", content: [{ type: "script" }] } });
    expect(bad.statusCode).toBe(400);
    expect((await boris.post(`/api/databases/${db.id}/query`, {})).json().total).toBe(2);
    const note = (await boris.post("/api/inbox", { text: "Note\n\n<details>\n<summary>Plus</summary>\n\nx\n\n</details>" })).json().page;
    expect((await blocks(note.id)).map((b) => b.type)).toContain("details");
  });
});
