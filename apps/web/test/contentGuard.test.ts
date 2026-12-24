// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { Editor, getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import { pluginNodes } from "../src/plugins/nodes";
import { parsePluginNode, schemaKey, unknownTypes } from "../src/editor/contentGuard";
import type { ClientPluginInfo } from "@nootion/shared";

const BLOCK = "plugin_kanban__board";

/** A page as the server has it: a paragraph, then a plugin block. */
function sharedPage() {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment("default");
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText("Hello")]);
  const block = new Y.XmlElement(BLOCK);
  block.setAttribute("data", '{"cards":3}');
  fragment.insert(0, [p, block]);
  return doc;
}

/** Another device's copy of the page, kept in step with the first one. */
function copyOf(source: Y.Doc) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(source));
  return doc;
}

const names = (doc: Y.Doc) =>
  doc
    .getXmlFragment("default")
    .toArray()
    .map((t) => (t as Y.XmlElement).nodeName);

const editors: Editor[] = [];
function open(doc: Y.Doc, opts: { check: boolean; missing?: Parameters<typeof pluginNodes>[2]; onError?: () => void }) {
  const editor = new Editor({
    element: document.createElement("div"),
    enableContentCheck: opts.check,
    onContentError: () => opts.onError?.(),
    extensions: [StarterKit.configure({ undoRedo: false }), ...pluginNodes([], null, opts.missing), Collaboration.configure({ document: doc })],
  });
  editors.push(editor);
  return editor;
}
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

describe("blocks the editor doesn't know", () => {
  it("are deleted from the shared page by the sync without the content check (the bug)", () => {
    const doc = copyOf(sharedPage());
    open(doc, { check: false });
    expect(names(doc)).toEqual(["paragraph"]);
  });

  it("are kept with the content check, which reports them instead", () => {
    const doc = copyOf(sharedPage());
    let errors = 0;
    const editor = open(doc, { check: true, onError: () => errors++ });
    expect(names(doc)).toEqual(["paragraph", BLOCK]);
    expect(errors).toBe(1);
    // Nothing typed reaches the page while it is in that state.
    editor.commands.insertContentAt(1, "x");
    expect(doc.getXmlFragment("default").toString()).not.toContain("xHello");
    expect(names(doc)).toEqual(["paragraph", BLOCK]);
  });

  it("are kept when they arrive while the page is open (another person inserts one)", () => {
    const server = new Y.Doc();
    const doc = new Y.Doc();
    server.on("update", (u: Uint8Array) => Y.applyUpdate(doc, u));
    let errors = 0;
    open(doc, { check: true, onError: () => errors++ });
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText("Hi")]);
    server.getXmlFragment("default").insert(0, [p]);
    expect(errors).toBe(0);
    const block = new Y.XmlElement(BLOCK);
    block.setAttribute("data", "{}");
    server.getXmlFragment("default").insert(1, [block]);
    expect(errors).toBe(1);
    expect(names(doc)).toEqual(["paragraph", BLOCK]);
  });

  it("are found in the shared content, with their attributes, nested ones too", () => {
    const doc = sharedPage();
    const quote = new Y.XmlElement("blockquote");
    const inner = new Y.XmlElement("plugin_poll__question");
    inner.setAttribute("data", "{}");
    inner.setAttribute("blockId", "b1");
    quote.insert(0, [inner]);
    doc.getXmlFragment("default").insert(2, [quote]);
    const { nodes, marks } = unknownTypes(doc.getXmlFragment("default"), getSchema([StarterKit]));
    expect([...nodes.keys()]).toEqual([BLOCK, "plugin_poll__question"]);
    expect([...nodes.get("plugin_poll__question")!]).toEqual(["data", "blockId"]);
    expect(marks).toEqual([]);
    expect(parsePluginNode(BLOCK)).toEqual({ pluginId: "kanban", blockId: "board" });
    expect(parsePluginNode("paragraph")).toBeNull();
  });

  it("finds marks the schema lacks", () => {
    const doc = new Y.Doc();
    const p = new Y.XmlElement("paragraph");
    const text = new Y.XmlText();
    text.insert(0, "Hi", { sparkle: {}, bold: {} });
    p.insert(0, [text]);
    doc.getXmlFragment("default").insert(0, [p]);
    expect(unknownTypes(doc.getXmlFragment("default"), getSchema([StarterKit])).marks).toEqual(["sparkle"]);
  });

  it("of a plugin that isn't installed are kept as placeholders, and survive edits of the page", () => {
    const doc = copyOf(sharedPage());
    let errors = 0;
    const editor = open(doc, { check: true, missing: [{ name: BLOCK, pluginId: "kanban", blockId: "board", attrs: ["data"] }], onError: () => errors++ });
    expect(errors).toBe(0);
    expect(editor.state.doc.child(1).type.name).toBe(BLOCK);
    editor.commands.insertContentAt(1, "Oh, ");
    const block = doc.getXmlFragment("default").get(1) as Y.XmlElement;
    expect(doc.getXmlFragment("default").get(0).toString()).toContain("Oh, Hello");
    expect(block.nodeName).toBe(BLOCK);
    expect(block.getAttribute("data")).toBe('{"cards":3}');
  });

  it("of an installed plugin win over a placeholder of the same name", () => {
    const plugin = { id: "kanban", name: "Kanban", blocks: [{ id: "board", title: "Board", defaultData: {} }] } as unknown as ClientPluginInfo;
    const nodes = pluginNodes([plugin], null, [{ name: BLOCK, pluginId: "kanban", blockId: "board", attrs: ["data"] }]);
    expect(nodes.map((n) => n.name)).toEqual([BLOCK]);
    expect(nodes[0].options).not.toHaveProperty("missing");
    expect(schemaKey([plugin])).toBe(BLOCK);
  });
});
