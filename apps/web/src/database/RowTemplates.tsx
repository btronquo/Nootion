import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutTemplate } from "lucide-react";
import { t, type DatabaseData, type PageDetail, type RowTemplate } from "@nootion/shared";
import { api } from "../lib/api";
import { keys, useRefreshPages } from "../lib/queries";
import { pageIcon } from "../lib/icons";
import { askConfirm } from "../lib/confirm";
import { dbKey, useDatabase } from "./hooks";
import { Popover } from "./Popover";

export const rowTemplateName = (tpl: RowTemplate) => tpl.title.trim() || t("template.untitled");

/** The database's row templates, the default one first. */
export function orderedRowTemplates(data: DatabaseData | undefined): RowTemplate[] {
  if (!data) return [];
  const list = [...data.templates];
  const at = list.findIndex((tpl) => tpl.id === data.defaultTemplateId);
  if (at > 0) list.unshift(...list.splice(at, 1));
  return list;
}

/**
 * Applies a row template to existing rows: its content is added to theirs (in place of an empty body), and its cells
 * fill only their empty cells. Asks first when there are several rows.
 */
export function useApplyRowTemplate(databaseId: string) {
  const qc = useQueryClient();
  const refreshPages = useRefreshPages();
  return async (template: RowTemplate, rowIds: string[], onConfirmed?: () => void): Promise<boolean> => {
    if (rowIds.length > 1 && !(await askConfirm(t("template.confirmApply", { count: rowIds.length, name: rowTemplateName(template) })))) return false;
    onConfirmed?.();
    const { skipped } = await api<{ applied: number; skipped: number }>(`/databases/${databaseId}/rows/apply-template`, {
      method: "POST",
      body: { templateId: template.id, rowIds },
    });
    await Promise.all([
      qc.invalidateQueries({ queryKey: dbKey(databaseId) }),
      ...rowIds.flatMap((id) => [qc.invalidateQueries({ queryKey: keys.page(id) }), qc.invalidateQueries({ queryKey: ["database-row", id] })]),
      // Subpages copied from the template show in the sidebar.
      refreshPages(),
    ]);
    if (skipped) alert(t("template.skippedRows", { count: skipped }));
    return true;
  };
}

const item = "flex w-full min-w-0 items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800";

/** A menu of the database's row templates, to apply one to the given rows. */
export function ApplyRowTemplateMenu({
  data,
  rowIds,
  anchor,
  onClose,
  onDone,
}: {
  data: DatabaseData;
  rowIds: string[];
  anchor: HTMLElement;
  onClose: () => void;
  onDone?: () => void;
}) {
  const apply = useApplyRowTemplate(data.id);
  const [busy, setBusy] = useState<string | null>(null);
  const pick = async (tpl: RowTemplate) => {
    try {
      if (await apply(tpl, rowIds, () => setBusy(tpl.id))) onDone?.();
      onClose();
    } catch (e) {
      alert((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={280}>
      <div role="menu" aria-label={t("template.apply")} data-apply-template-menu>
        <div className="px-2 pb-1 pt-1 text-xs font-medium text-neutral-500">{t("template.apply")}</div>
        {orderedRowTemplates(data).map((tpl) => (
          <button key={tpl.id} type="button" role="menuitem" className={item} disabled={!!busy} onClick={() => pick(tpl)} data-template={tpl.id}>
            <span className="w-5 shrink-0 text-center">{pageIcon(tpl.icon) ?? "📄"}</span>
            <span className="truncate">{busy === tpl.id ? t("template.applying") : rowTemplateName(tpl)}</span>
            {data.defaultTemplateId === tpl.id && (
              <span className="ml-auto shrink-0 rounded bg-blue-100 px-1.5 text-[10px] text-blue-700 dark:bg-blue-900/60 dark:text-blue-200">
                {t("template.default")}
              </span>
            )}
          </button>
        ))}
        <p className="px-2 pb-1 pt-1.5 text-xs text-neutral-500">{t("template.applyHint")}</p>
      </div>
    </Popover>
  );
}

/** The database's row templates, offered on a row whose page is still empty. */
export function RowTemplatePicker({ page }: { page: PageDetail }) {
  const database = useDatabase(page.parentId ?? "");
  const apply = useApplyRowTemplate(page.parentId ?? "");
  const [applying, setApplying] = useState<string | null>(null);
  const list = orderedRowTemplates(database.data);
  if (!list.length) return null;

  async function pick(tpl: RowTemplate) {
    setApplying(tpl.id);
    try {
      await apply(tpl, [page.id]);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setApplying(null);
    }
  }

  const chip =
    "flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800";
  return (
    <div className="mt-4 text-sm" data-row-template-picker>
      <div className="mb-2 flex items-center gap-1.5 text-neutral-500">
        <LayoutTemplate size={14} /> {t("template.startFrom")}
      </div>
      <div className="flex flex-wrap gap-2">
        {list.map((tpl) => (
          <button key={tpl.id} disabled={!!applying} onClick={() => pick(tpl)} className={chip} data-template={tpl.id}>
            <span>{pageIcon(tpl.icon) ?? "📄"}</span>
            <span className="max-w-48 truncate">{applying === tpl.id ? t("template.applying") : rowTemplateName(tpl)}</span>
            {database.data?.defaultTemplateId === tpl.id && (
              <span className="rounded bg-blue-100 px-1.5 text-[10px] text-blue-700 dark:bg-blue-900/60 dark:text-blue-200">{t("template.default")}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "Apply a template" in a row page's menu, when its database has templates. */
export function ApplyRowTemplateItem({ page, onClick }: { page: PageDetail; onClick: () => void }) {
  const database = useDatabase(page.parentId ?? "");
  if (!database.data?.templates.length) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
      title={t("template.applyHint")}
      data-apply-template
    >
      <LayoutTemplate size={15} className="text-neutral-500" /> {t("template.apply")}
    </button>
  );
}

/** The templates menu opened from a row page's menu: adds a template's content after the row's own. */
export function RowPageTemplateMenu({ page, anchor, onClose }: { page: PageDetail; anchor: HTMLElement; onClose: () => void }) {
  const database = useDatabase(page.parentId ?? "");
  if (!database.data) return null;
  return <ApplyRowTemplateMenu data={database.data} rowIds={[page.id]} anchor={anchor} onClose={onClose} />;
}
