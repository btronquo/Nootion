import { useState } from "react";
import { ChevronLeft, DatabaseZap, Plus } from "lucide-react";
import { t, VIEW_TYPES, type DatabaseData, type DatabaseViewInfo, type ViewSource, type ViewType } from "@nootion/shared";
import { Popover } from "./Popover";
import { useDatabaseList, type useDatabaseActions } from "./hooks";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { ViewIcon, viewTypeLabel } from "./ViewBar";

type Actions = ReturnType<typeof useDatabaseActions>;

const norm = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * The "+" of the view tabs: a new view, picked in a grid of layouts, of the database the open tab shows (this one, or
 * the other data source of that tab, named at the top), or a tab showing another data source (a database that exists,
 * or a new one made for it).
 */
export function AddViewMenu({
  anchor,
  hostId,
  hostTitle,
  hostIcon,
  source,
  views,
  actions,
  onSelect,
  onClose,
}: {
  anchor: HTMLElement;
  /** The database whose tabs these are (left out of the other sources). */
  hostId: string;
  hostTitle: string;
  hostIcon: string | null;
  /** The other data source of the open tab, if any: the grid's new views show it too. */
  source?: ViewSource;
  views: DatabaseViewInfo[];
  actions: Actions;
  onSelect: (viewId: string) => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const add = async (body: Parameters<Actions["createView"]["mutateAsync"]>[0]) => {
    onClose();
    const { view } = await actions.createView.mutateAsync(body);
    onSelect(view.id);
  };
  const addLayout = (type: ViewType) => {
    const count = views.filter((v) => v.type === type && v.source?.id === source?.id).length;
    return add({ name: count ? `${viewTypeLabel(type)} ${count + 1}` : viewTypeLabel(type), type, ...(source ? { sourceId: source.id } : {}) });
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={picking ? 300 : 288}>
      {picking ? (
        <SourcePicker
          hostId={hostId}
          onBack={() => setPicking(false)}
          onPick={(d) => add({ name: pageTitle(d.title), type: "table", sourceId: d.id })}
          onCreate={(title) => add({ name: title || t("viewSource.newName"), type: "table", newSource: { title: title || t("viewSource.newName") } })}
        />
      ) : (
        <div data-add-view-menu>
          <div className="flex min-w-0 items-center gap-1 px-2 pb-1.5 pt-1 text-xs font-medium text-neutral-500" data-add-view-target={source?.id ?? hostId}>
            <span className="shrink-0">{t("view.new")}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">{pageIcon(source ? source.icon : hostIcon) ?? "🗃"}</span>
            <span className="truncate text-neutral-700 dark:text-neutral-200">{pageTitle(source ? source.title : hostTitle)}</span>
          </div>
          <div className="grid grid-cols-3 gap-0.5" role="group" aria-label={t("view.new")}>
            {VIEW_TYPES.map((type) => (
              <button
                key={type}
                data-add-view={type}
                onClick={() => void addLayout(type)}
                className="flex flex-col items-center gap-1.5 rounded-md px-1 py-2.5 text-xs text-neutral-700 hover:bg-neutral-100 focus-visible:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800"
              >
                <span className="text-neutral-500 dark:text-neutral-400">
                  <ViewIcon type={type} size={20} />
                </span>
                {viewTypeLabel(type)}
              </button>
            ))}
          </div>
          <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
          <button
            data-add-view-source
            onClick={() => setPicking(true)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <DatabaseZap size={15} className="shrink-0 text-neutral-500" />
            <span className="min-w-0 flex-1">
              <span className="block">{t("viewSource.add")}</span>
              <span className="block text-xs text-neutral-500">{t("viewSource.addHint")}</span>
            </span>
          </button>
        </div>
      )}
    </Popover>
  );
}

/** Choosing the database that a new tab shows: one in the same space that the user can open, or a new one. */
function SourcePicker({
  hostId,
  onBack,
  onPick,
  onCreate,
}: {
  hostId: string;
  onBack: () => void;
  onPick: (database: { id: string; title: string }) => void;
  onCreate: (title: string) => void;
}) {
  const list = useDatabaseList();
  const [query, setQuery] = useState("");
  const space = list.data?.find((d) => d.id === hostId)?.workspaceId;
  const databases = (list.data ?? []).filter(
    (d) => d.id !== hostId && (!space || d.workspaceId === space) && norm(pageTitle(d.title)).includes(norm(query.trim())),
  );
  const title = query.trim();
  return (
    <div data-view-source-picker>
      <div className="mb-1 flex items-center gap-1">
        <button onClick={onBack} aria-label={t("common.back")} className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
          <ChevronLeft size={16} />
        </button>
        <span className="text-sm font-medium">{t("viewSource.add")}</span>
      </div>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (databases[0]) onPick(databases[0]);
          else onCreate(title);
        }}
        placeholder={t("linkedView.search")}
        aria-label={t("linkedView.search")}
        className="mb-1 w-full rounded border border-neutral-200 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-neutral-400 dark:border-neutral-700"
      />
      <div className="max-h-64 overflow-y-auto text-sm">
        {databases.map((d) => (
          <button
            key={d.id}
            data-view-source={d.id}
            onClick={() => onPick(d)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <span className="w-4 shrink-0 text-center">{pageIcon(d.icon) ?? "🗃"}</span>
            <span className="truncate">{pageTitle(d.title)}</span>
          </button>
        ))}
        {list.isLoading && <p className="px-2 py-1 text-neutral-400">{t("common.loading")}</p>}
        {list.data && !databases.length && <p className="px-2 py-1 text-neutral-500">{t("relation.none")}</p>}
      </div>
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
      <button
        data-view-source-new
        onClick={() => onCreate(title)}
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <Plus size={15} className="shrink-0 text-neutral-500" />
        <span className="truncate">{title ? t("viewSource.newNamed", { title }) : t("viewSource.new")}</span>
      </button>
    </div>
  );
}

/** What a tab of another data source says of it: the database it shows. */
export function sourceHint(data: Pick<DatabaseData, "views">, viewId: string): string | undefined {
  const source = data.views.find((v) => v.id === viewId)?.source;
  return source ? t("viewSource.tabHint", { title: pageTitle(source.title) }) : undefined;
}
