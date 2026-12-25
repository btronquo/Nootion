import { useCallback, useRef, useState } from "react";
import * as Y from "yjs";
import type { Editor } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { useQueryClient } from "@tanstack/react-query";
import { pluginNodeName, type ClientPluginInfo } from "@nootion/shared";

/** Name of a plugin block's editor node: plugin_<plugin>__<block>. */
const PLUGIN_NODE = /^plugin_(.+?)__(.+)$/;
/** How the sync names the marks that may overlap (several comments on one passage): "<mark>--<hash>". */
const HASHED_MARK = /(.*)(--[a-zA-Z0-9+/=]{8})$/;

/** A block of a plugin that isn't installed (or no longer has it): kept in the page as a placeholder. */
export interface MissingPluginBlock {
  name: string;
  pluginId: string;
  blockId: string;
  /** Its attributes in the shared content, so that none is dropped when the page is edited. */
  attrs: string[];
}

/** Blocks and marks of the shared content that the editor's schema doesn't have. */
export function unknownTypes(fragment: Y.XmlFragment, schema: Schema) {
  const nodes = new Map<string, Set<string>>();
  const marks = new Set<string>();
  const visit = (type: Y.XmlElement | Y.XmlText | Y.XmlHook) => {
    if (type instanceof Y.XmlElement) {
      if (!schema.nodes[type.nodeName]) {
        const attrs = nodes.get(type.nodeName) ?? new Set<string>();
        for (const key of Object.keys(type.getAttributes())) attrs.add(key);
        nodes.set(type.nodeName, attrs);
      }
      type.toArray().forEach(visit);
    } else if (type instanceof Y.XmlText) {
      for (const delta of type.toDelta() as { attributes?: Record<string, unknown> }[]) {
        for (const key of Object.keys(delta.attributes ?? {})) {
          const name = HASHED_MARK.exec(key)?.[1] ?? key;
          if (!schema.marks[name]) marks.add(name);
        }
      }
    }
  };
  fragment.toArray().forEach(visit);
  return { nodes, marks: [...marks] };
}

/** Splits the name of a plugin block's node, or null for any other block. */
export function parsePluginNode(name: string): { pluginId: string; blockId: string } | null {
  const m = PLUGIN_NODE.exec(name);
  return m ? { pluginId: m[1], blockId: m[2] } : null;
}

export interface ContentGuard {
  /** Changes when the editor must be built again, with a new schema: a key for it. */
  generation: number;
  /** Plugin blocks of the page that no installed plugin has. */
  missing: MissingPluginBlock[];
  /** The page holds blocks this version of the app doesn't know: it can't be edited until it is reloaded. */
  unknown: boolean;
  /** The content is invalid for another reason: let the sync repair it, as it always did. */
  lenient: boolean;
}

/**
 * Keeps a page's editor from deleting what it can't show. The live sync drops from the shared page (for everyone) the
 * blocks its schema lacks: a plugin installed since this app loaded its list of plugins, a plugin uninstalled... With
 * the content check on, it stops instead (the editor then makes no change) and calls `onContentError`. The list of
 * plugins is then fetched again and the editor rebuilt with their blocks, and with placeholders for blocks of plugins
 * that aren't installed. Blocks the app doesn't know at all (from a newer version) leave the page read-only.
 */
export function useContentGuard(doc: Y.Doc) {
  const qc = useQueryClient();
  const [guard, setGuard] = useState<ContentGuard>({ generation: 0, missing: [], unknown: false, lenient: false });
  const busy = useRef(false);
  const onContentError = useCallback(
    ({ editor }: { editor: Editor }) => {
      if (busy.current) return;
      busy.current = true;
      void (async () => {
        try {
          await qc.refetchQueries({ queryKey: ["plugins"], exact: true });
        } catch {
          // The old list then: its placeholders still keep the blocks.
        }
        busy.current = false;
        if (doc.isDestroyed) return;
        const plugins = qc.getQueryData<ClientPluginInfo[]>(["plugins"]) ?? [];
        const provided = new Set(plugins.flatMap((p) => p.blocks.map((b) => pluginNodeName(p.id, b.id))));
        const { nodes, marks } = unknownTypes(doc.getXmlFragment("default"), editor.schema);
        setGuard((g) => {
          if (!nodes.size && !marks.length) return g.lenient ? g : { ...g, lenient: true, generation: g.generation + 1 };
          const missing = new Map(g.missing.map((m) => [m.name, m]));
          let changed = false;
          let unknown = marks.length > 0;
          for (const [name, attrs] of nodes) {
            if (provided.has(name)) {
              changed = true;
              continue;
            }
            const plugin = parsePluginNode(name);
            if (!plugin) {
              unknown = true;
              continue;
            }
            const before = missing.get(name);
            const all = [...new Set([...(before?.attrs ?? []), ...attrs])];
            if (!before || all.length !== before.attrs.length) changed = true;
            missing.set(name, { name, ...plugin, attrs: all });
          }
          // Nothing new to build the editor with: the page stays as it is (read-only), and the loop ends here.
          if (!changed) return unknown && !g.unknown ? { ...g, unknown } : g;
          return { ...g, missing: [...missing.values()], unknown: g.unknown || unknown, generation: g.generation + 1 };
        });
      })();
    },
    [doc, qc],
  );
  return { guard, onContentError };
}

/** The plugin blocks the plugins put in the schema: an editor is built again when they change. */
export function schemaKey(plugins: ClientPluginInfo[]): string {
  return plugins
    .flatMap((p) => p.blocks.map((b) => pluginNodeName(p.id, b.id)))
    .sort()
    .join(",");
}
