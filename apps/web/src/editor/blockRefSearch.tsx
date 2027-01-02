import type { Editor, Range } from "@tiptap/core";
import { TextQuote } from "lucide-react";
import { t, type BlockSearchResult } from "@nootion/shared";
import { api } from "../lib/api";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { item } from "./suggestion";

/**
 * "((" then words: the blocks that have them, in the pages the user can read (this page's first, with nothing typed
 * yet). Picking one puts a reference to it in place of what was typed.
 */
let latest = "";

export function blockRefItems(pageId: string) {
  return async ({ query }: { query: string }) => {
    latest = query;
    // A pause in the typing before asking the server: one request for the words, not one per letter.
    await new Promise((r) => setTimeout(r, 150));
    if (query !== latest) return [];
    const params = new URLSearchParams({ page: pageId, limit: "12" });
    if (query.trim()) params.set("q", query.trim());
    const found = await api<{ blocks: BlockSearchResult[] }>(`/blocks/search?${params}`)
      .then((r) => r.blocks)
      .catch(() => []);
    // Not the line being typed on (it has the words after "((").
    return found
      .filter((b) => !b.text.includes("(("))
      .map((b) =>
        item(
          b.text || t("blockRef.label"),
          b.pageId === pageId ? t("blockRef.thisPage") : pageTitle(b.pageTitle),
          pageIcon(b.pageIcon) ?? <TextQuote size={16} />,
          (e, r) => void insertBlockReference(e, r, b),
        ),
      );
  };
}

/** Puts a reference to the block in place of `range`: the block gets an id first when it has none. */
export async function insertBlockReference(editor: Editor, range: Range, b: BlockSearchResult) {
  let blockId = b.blockId;
  if (!blockId) {
    try {
      blockId = (await api<{ blockId: string }>("/blocks/anchor", { method: "POST", body: { pageId: b.pageId, path: b.path, type: b.type } })).blockId;
    } catch (err) {
      alert((err as Error).message);
      return;
    }
  }
  if (editor.isDestroyed) return;
  editor
    .chain()
    .focus()
    .insertContentAt(range, [
      { type: "blockMention", attrs: { target: blockId, pageId: b.pageId } },
      { type: "text", text: " " },
    ])
    .run();
}
