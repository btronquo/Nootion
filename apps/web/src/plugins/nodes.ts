import { Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { pluginNodeName, type ClientPluginInfo } from "@nootion/shared";
import { PluginBlockView, type PluginNodeOptions } from "./PluginBlockView";
import type { MissingPluginBlock } from "../editor/contentGuard";

/**
 * Editor nodes of every installed plugin's blocks, enabled or not: a page keeps its plugin blocks
 * (shown as placeholders) while a plugin is off. The block's data is kept as a JSON string.
 */
export function pluginNodes(plugins: ClientPluginInfo[], pageId: string | null = null, missing: MissingPluginBlock[] = []) {
  const installed = plugins.flatMap((p) =>
    p.blocks.map((block) => {
      const name = pluginNodeName(p.id, block.id);
      return Node.create<PluginNodeOptions>({
        name,
        group: "block",
        atom: true,
        draggable: true,
        selectable: true,
        addOptions: () => ({ pluginId: p.id, pluginName: p.name, block, pageId }),
        addAttributes: () => ({ data: { default: JSON.stringify(block.defaultData) } }),
        parseHTML: () => [{ tag: `div[data-plugin-block="${name}"]`, getAttrs: (el) => ({ data: (el as HTMLElement).dataset.data ?? "{}" }) }],
        renderHTML: ({ node }) => ["div", { "data-plugin-block": name, "data-data": node.attrs.data }],
        addNodeView: () => ReactNodeViewRenderer(PluginBlockView),
      });
    }),
  );
  const names = new Set(installed.map((n) => n.name));
  return [...installed, ...missing.filter((m) => !names.has(m.name)).map(missingNode)];
}

/**
 * Node of a block whose plugin isn't installed (or no longer has it), found in a page: without it, opening the page
 * would delete the block for everyone. It keeps the block as it is (all its attributes) and shows a placeholder.
 */
function missingNode(m: MissingPluginBlock) {
  const block = { id: m.blockId, title: m.blockId, description: "", icon: "🧩", keywords: "", defaultData: {} };
  return Node.create<PluginNodeOptions>({
    name: m.name,
    group: "block",
    atom: true,
    draggable: true,
    selectable: true,
    addOptions: () => ({ pluginId: m.pluginId, pluginName: m.pluginId, block, pageId: null, missing: true }),
    addAttributes: () => Object.fromEntries([...new Set(["data", ...m.attrs])].map((key) => [key, { default: null }])),
    parseHTML: () => [{ tag: `div[data-plugin-block="${m.name}"]`, getAttrs: (el) => ({ data: (el as HTMLElement).dataset.data ?? null }) }],
    renderHTML: ({ node }) => ["div", { "data-plugin-block": m.name, "data-data": node.attrs.data }],
    addNodeView: () => ReactNodeViewRenderer(PluginBlockView),
  });
}
