import { afterEach, describe, expect, it, vi } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { CODE_LANGUAGES, lowlight } from "../src/editor/codeLanguages";
import { NootionCodeBlock } from "../src/editor/codeBlock";

// Its own file: the grammars must not be loaded yet when a test starts.
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    text: {},
    paragraph: { group: "block", content: "text*" },
    codeBlock: { group: "block", content: "text*", code: true, attrs: { language: { default: null }, wrap: { default: false } } },
  },
});

const highlightPlugin = () => (NootionCodeBlock.config.addProseMirrorPlugins as (this: unknown) => Plugin[]).call({ name: "codeBlock", parent: () => [] })[0]!;

/** An editor reduced to what the plugin uses: its state, and the transactions it dispatches. */
function openPage(language: string, count: number) {
  const plugin = highlightPlugin();
  const blocks = Array.from({ length: count }, (_, i) => [
    schema.node("paragraph", null, [schema.text(`Step ${i}`)]),
    schema.node("codeBlock", { language }, [schema.text(`def step_${i}(x):\n    return x * ${i}  # done\n`)]),
  ]).flat();
  const view = {
    isDestroyed: false,
    dispatched: 0,
    state: EditorState.create({ doc: schema.node("doc", null, blocks), plugins: [plugin] }),
    dispatch(tr: Transaction) {
      this.dispatched++;
      this.state = this.state.apply(tr);
    },
  };
  const destroy = plugin.spec.view!(view as never).destroy!;
  const decorations = () => (plugin.props.decorations!.call(plugin, view.state) as DecorationSet).find().length;
  return { view, decorations, close: () => ((view.isDestroyed = true), destroy()) };
}

// Lets the grammar imports resolve, and whatever they set off run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

afterEach(() => vi.restoreAllMocks());

describe("colouring code blocks as their grammar arrives", () => {
  it("colours a page full of blocks again once, not once per block", async () => {
    const highlight = vi.spyOn(lowlight, "highlight");
    const page = openPage("python", 300);
    expect(page.decorations()).toBe(0);
    await settle();
    expect(page.view.dispatched).toBe(1);
    expect(highlight).toHaveBeenCalledTimes(300);
    expect(page.decorations()).toBeGreaterThan(300);
    page.close();
  });

  it("doesn't refresh endlessly when a grammar can't be loaded", async () => {
    vi.spyOn(
      CODE_LANGUAGES.find((l) => l.id === "rust")!,
      "load",
    ).mockRejectedValue(new Error("offline"));
    const page = openPage("rust", 3);
    await settle();
    expect(page.view.dispatched).toBe(0);
    expect(page.decorations()).toBe(0);
    page.close();
  });
});
