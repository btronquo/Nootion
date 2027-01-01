import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { ownViews, t, type DatabaseData, type PageDetail } from "@nootion/shared";
import { api } from "../lib/api";
import { askConfirm } from "../lib/confirm";
import { rememberedViewId } from "./hooks";
import { findDatabaseBlock, simpleTableJson, tableCells } from "./simpleTable";

/**
 * Asks, then turns the database block into a simple table. `hostId` is the page being edited. Resolves false when
 * nothing changed (cancelled, or the block went away meanwhile).
 */
export async function turnIntoSimpleTable(editor: Editor, block: { node: Node; pos: number }, hostId: string): Promise<boolean> {
  const databaseId = block.node.attrs.pageId as string | null;
  if (!databaseId) return false;
  const linkId = (block.node.attrs.linkId as string | null) ?? undefined;
  const linked = !!block.node.attrs.linked;
  const query = linked && linkId ? `?${new URLSearchParams({ page: hostId, block: linkId })}` : "";
  const [{ database: data }, meta] = await Promise.all([
    api<{ database: DatabaseData }>(`/databases/${databaseId}${query}`),
    linked ? Promise.resolve(null) : api<{ page: PageDetail }>(`/pages/${databaseId}`).catch(() => null),
  ]);
  // The database goes with the block only when it is this page's own and the user may delete it: not a linked view
  // (the database is shown elsewhere), nor one that only appears here.
  const trash = !linked && meta?.page.parentId === hostId && meta.page.role === "full";
  const title = data.title.trim() || t("common.untitled");
  const ok = await askConfirm(t(trash ? "block.simpleTableConfirm" : "block.simpleTableConfirmKeep", { title }), {
    confirmLabel: t("block.simpleTableAction"),
    danger: trash,
  });
  if (!ok || editor.isDestroyed) return false;
  const pos = findDatabaseBlock(editor.state.doc, block);
  if (pos === null) return false;
  // A tab of another data source shows other rows: the table is made of this database's own, as its first view shows them.
  const views = ownViews(data.views);
  const view = views.find((v) => v.id === rememberedViewId(databaseId, linkId)) ?? views[0];
  const table = editor.schema.nodeFromJSON(simpleTableJson(tableCells(data, view)));
  const node = editor.state.doc.nodeAt(pos)!;
  editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, table).scrollIntoView());
  if (trash) await api(`/pages/${databaseId}`, { method: "DELETE" });
  return true;
}
