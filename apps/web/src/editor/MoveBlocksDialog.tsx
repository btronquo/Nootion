import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { Database, FileText } from "lucide-react";
import { t } from "@nootion/shared";
import { useWorkspacePages, useWorkspaces } from "../lib/queries";
import { workspaceName } from "../lib/labels";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { Modal, Select } from "../components/ui";
import { blocksToMove, linksTo, moveBlocksToPage } from "./moveToPage";

/**
 * "Move to…" of a block's menu (or of several selected blocks): chooses a page, of this space or another, and the
 * blocks go to its end, as when dropped on a link to it. They keep their ids: links to them lead to their new page.
 */
export function MoveBlocksDialog({
  editor,
  pageId,
  workspaceId,
  range,
  onClose,
}: {
  editor: Editor;
  pageId: string;
  workspaceId: string;
  range: { from: number; to: number };
  onClose: () => void;
}) {
  const spaces = useWorkspaces().data ?? [];
  const [space, setSpace] = useState(workspaceId);
  const list = useWorkspacePages(space);
  const [query, setQuery] = useState("");
  // The blocks, followed through the edits made while the dialog is open (someone else typing above them).
  const where = useRef(range);
  useEffect(() => {
    const follow = ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.docChanged) return;
      const from = transaction.mapping.mapResult(where.current.from, 1);
      const to = transaction.mapping.mapResult(where.current.to, -1);
      if (to.pos <= from.pos || (from.deleted && to.deleted)) return onClose();
      where.current = { from: from.pos, to: to.pos };
    };
    editor.on("transaction", follow);
    return () => {
      editor.off("transaction", follow);
    };
  }, [editor, onClose]);

  const choices = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return (list.data ?? []).filter((p) => p.id !== pageId && p.kind === "page" && pageTitle(p.title).toLocaleLowerCase().includes(q)).slice(0, 50);
  }, [list.data, pageId, query]);

  const move = (target: string, label: string) => {
    const { from, to } = where.current;
    const nodes = blocksToMove(editor.state.doc, from, to);
    // A line holding the link to the page it would go to would then lead to itself.
    if (!nodes || linksTo(nodes, target)) return onClose();
    onClose();
    void moveBlocksToPage(editor.view, { target, from, to, nodes }, pageId, label);
  };

  const row = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800";
  return (
    <Modal title={t("block.moveToTitle")} onClose={onClose}>
      {spaces.length > 1 && (
        <label className="mb-2 flex items-center gap-2 text-sm">
          <span className="shrink-0 text-neutral-500">{t("page.moveSpace")}</span>
          <Select value={space} onChange={(e) => setSpace(e.target.value)} className="w-full" data-move-space>
            {spaces.map((w) => (
              <option key={w.id} value={w.id}>
                {workspaceName(w)}
              </option>
            ))}
          </Select>
        </label>
      )}
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && choices[0]) {
            e.preventDefault();
            move(choices[0].id, pageTitle(choices[0].title));
          }
        }}
        placeholder={t("page.moveSearch")}
        aria-label={t("page.moveSearch")}
        className="mb-2 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900"
      />
      <div className="max-h-72 overflow-y-auto" data-move-block-choices>
        {choices.map((p) => (
          <button key={p.id} type="button" className={row} onClick={() => move(p.id, pageTitle(p.title))}>
            <span className="w-4 shrink-0 text-center">
              {pageIcon(p.icon) ??
                (p.kind === "database" ? (
                  <Database size={14} className="inline text-neutral-400" />
                ) : (
                  <FileText size={14} className="inline text-neutral-400" />
                ))}
            </span>
            <span className="truncate">{pageTitle(p.title)}</span>
          </button>
        ))}
        {list.data && choices.length === 0 && <p className="px-2 py-1.5 text-sm text-neutral-500">{t("block.moveToNone")}</p>}
      </div>
      <p className="mt-2 text-xs text-neutral-500">{t("block.moveToHelp")}</p>
    </Modal>
  );
}
