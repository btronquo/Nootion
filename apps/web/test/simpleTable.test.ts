import { describe, expect, it } from "vitest";
import { Node, getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import type { DatabaseData, DatabaseProperty, DatabaseRow, DatabaseViewInfo } from "@nootion/shared";
import { findDatabaseBlock, simpleTableJson, tableCells } from "../src/database/simpleTable";

/** The database block's attributes, without its view. */
const DatabaseBlock = Node.create({
  name: "databaseBlock",
  group: "block",
  atom: true,
  addAttributes: () => ({ pageId: { default: null }, linked: { default: false }, linkId: { default: null } }),
});

const prop = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}, position = 0): DatabaseProperty => ({
  id,
  name: id.toUpperCase(),
  type,
  config,
  position,
});
const row = (id: string, title: string, values: DatabaseRow["values"]): DatabaseRow => ({
  id,
  title,
  icon: null,
  values,
  cover: null,
  coverPosition: 50,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  createdBy: null,
});

const properties = [
  prop("name", "title"),
  prop("status", "select", { options: [{ id: "o1", name: "Done", color: "green" }] }),
  prop("done", "checkbox"),
  prop("link", "relation"),
  prop("notes", "text"),
  prop("go", "button"),
  prop("score", "formula"),
];
const data = {
  id: "db",
  title: "Tasks",
  icon: null,
  role: "full",
  locked: false,
  properties,
  views: [],
  rows: [
    row("r1", "Write", { status: "o1", done: true, link: ["x"], notes: "a\nb", score: { kind: "boolean", value: true } }),
    row("r2", "Read", { done: false, score: { kind: "error", value: "oops" } }),
  ],
  people: {},
  related: { x: { title: "Other", icon: null, databaseId: "db2" } },
  rollupTargets: {},
  templates: [],
  defaultTemplateId: null,
} as unknown as DatabaseData;

const view = (config: DatabaseViewInfo["config"]): DatabaseViewInfo => ({ id: "v", name: "Table", type: "table", config, position: 0 });

describe("turning a database into a simple table", () => {
  it("writes a line of column names, then the text each row shows, without buttons", () => {
    expect(tableCells(data, undefined)).toEqual([
      ["NAME", "STATUS", "DONE", "LINK", "NOTES", "SCORE"],
      ["Write", "Done", "✓", "Other", "a\nb", "✓"],
      ["Read", "", "", "", "", ""],
    ]);
  });

  it("follows the view's column order and leaves its hidden columns out, the title first", () => {
    const v = view({ columns: [{ propertyId: "notes" }, { propertyId: "name" }, { propertyId: "status", hidden: true }] });
    expect(tableCells(data, v)[0]).toEqual(["NAME", "NOTES", "DONE", "LINK", "SCORE"]);
  });

  it("keeps the rows a filter hides, in the view's sort order", () => {
    const v = view({ filters: [{ propertyId: "done", operator: "checked" }], sorts: [{ propertyId: "name", direction: "asc" }] } as DatabaseViewInfo["config"]);
    expect(tableCells(data, v).map((line) => line[0])).toEqual(["NAME", "Read", "Write"]);
  });

  it("builds a table of the editor, with a header line and line breaks inside cells", () => {
    const schema = getSchema([StarterKit, TableKit]);
    const table = schema.nodeFromJSON(
      simpleTableJson([
        ["A", "B"],
        ["x\ny", ""],
      ]),
    );
    table.check();
    expect(table.childCount).toBe(2);
    expect(table.child(0).child(0).type.name).toBe("tableHeader");
    expect(table.child(1).child(0).type.name).toBe("tableCell");
    expect(table.child(1).child(0).firstChild!.childCount).toBe(3);
    expect(table.child(1).child(1).textContent).toBe("");
  });

  it("finds the database block again after the page changed", () => {
    const schema = getSchema([StarterKit, DatabaseBlock]);
    const block = schema.node("databaseBlock", { pageId: "db" });
    const before = schema.node("doc", null, [block]);
    const after = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("new")]), schema.node("databaseBlock", { pageId: "other" }), block]);
    expect(findDatabaseBlock(before, { node: block, pos: 0 })).toBe(0);
    const pos = findDatabaseBlock(after, { node: block, pos: 0 })!;
    expect(after.nodeAt(pos)?.attrs.pageId).toBe("db");
    expect(findDatabaseBlock(schema.node("doc", null, [schema.node("paragraph")]), { node: block, pos: 0 })).toBeNull();
  });
});
