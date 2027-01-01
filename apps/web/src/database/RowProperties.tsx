import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import {
  atLeast,
  propertiesDisplayOf,
  PROPERTY_VISIBILITIES,
  splitRowProperties,
  type CellValue,
  type DatabaseProperty,
  type DatabaseRow,
  type PageRole,
  type PropertiesDisplay,
  type PropertyVisibility,
  type RelatedRow,
  type SelectOption,
} from "@nootion/shared";
import { api } from "../lib/api";
import { sendOrQueue, useOfflineQueue, withQueuedRow } from "../lib/offline";
import { Cell } from "./Cell";
import { PropertyIcon } from "./icons";
import { newOption } from "./OptionPicker";
import { coverPropertyOf, t } from "@nootion/shared";
import { keys } from "../lib/queries";
import { RowStructure } from "./subItems";
import { Popover } from "./Popover";
import { useSession } from "../lib/session";
import { visibilityLabel } from "./propertyVisibility";

interface RowData {
  properties: DatabaseProperty[];
  row: DatabaseRow;
  role: PageRole;
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

/**
 * Name of a property in the list of an opened row. A long name goes on a second line, and past that the whole name
 * shows on hover.
 */
export function PropertyLabel({ prop, onOpen }: { prop: DatabaseProperty; onOpen?: (anchor: HTMLElement) => void }) {
  // With its description, if it has one.
  const tip = prop.config.description ? `${prop.name}\n${prop.config.description}` : prop.name;
  const inner = (
    <>
      <span className="mt-[3px] flex">
        <PropertyIcon type={prop.type} currency={prop.config.currency} size={14} />
      </span>
      <span className="line-clamp-2 min-w-0 break-words">{prop.name}</span>
    </>
  );
  // Editors open the property's options from its name (where it shows on the page).
  if (onOpen)
    return (
      <button
        type="button"
        title={tip}
        onClick={(e) => onOpen(e.currentTarget)}
        className="-ml-1 flex w-32 shrink-0 items-start gap-1.5 rounded px-1 py-1.5 text-left text-neutral-500 hover:bg-neutral-100 sm:w-40 dark:hover:bg-neutral-800"
        data-property-label
      >
        {inner}
      </button>
    );
  return (
    <div title={tip} className="flex w-32 shrink-0 items-start gap-1.5 py-1.5 text-neutral-500 sm:w-40">
      {inner}
    </div>
  );
}

/** Whether the properties under "N more properties" are open, remembered for each database on this device. */
function useMoreOpen(databaseId: string): [boolean, (open: boolean) => void] {
  const storageKey = `nootion.moreProperties.${databaseId}`;
  const [open, setOpen] = useState(() => localStorage.getItem(storageKey) === "1");
  return [
    open,
    (next) => {
      setOpen(next);
      if (next) localStorage.setItem(storageKey, "1");
      else localStorage.removeItem(storageKey);
    },
  ];
}

/**
 * Property list shown above the content of a database row opened as a page. `display` is the page's own choice
 * (null follows the reader's, from Appearance); properties hidden one by one go under "N more properties".
 */
export function RowProperties({
  databaseId,
  rowId,
  locked = false,
  display = null,
}: {
  databaseId: string;
  rowId: string;
  locked?: boolean;
  display?: PropertiesDisplay | null;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const mode = propertiesDisplayOf(display, user?.pageProperties);
  const [expanded, setExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useMoreOpen(databaseId);
  const [menu, setMenu] = useState<{ prop: DatabaseProperty; anchor: HTMLElement } | null>(null);
  const key = ["database-row", rowId] as const;
  const { pending } = useOfflineQueue();
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<RowData>(`/databases/${databaseId}/rows/${rowId}`),
    // Values changed offline show until the server has them.
    select: pending ? (d: RowData) => ({ ...d, row: withQueuedRow(databaseId, d.row) }) : undefined,
  });

  const update = useMutation({
    mutationFn: ({ propId, value }: { propId: string; value: CellValue }) =>
      sendOrQueue<{ row: DatabaseRow; related: Record<string, RelatedRow>; people: Record<string, string> }>(`/databases/${databaseId}/rows/${rowId}`, { values: { [propId]: value } }),
    onMutate: ({ propId, value }) =>
      qc.setQueryData<RowData>(key, (d) => (d ? { ...d, row: { ...d.row, values: { ...d.row.values, [propId]: value } } } : d)),
    onSuccess: (res) => res && qc.setQueryData<RowData>(key, (d) => (d ? { ...d, row: res.row, related: { ...d.related, ...res.related }, people: { ...d.people, ...res.people } } : d)),
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
    // Relations and rollups can show this row in other databases too; the cover column gives the page its cover.
    onSettled: (_res, _err, { propId }) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["database"] }),
        ...(coverPropertyOf(q.data?.properties ?? [])?.id === propId ? [qc.invalidateQueries({ queryKey: keys.page(rowId) })] : []),
      ]),
  });

  const setVisibility = useMutation({
    mutationFn: ({ prop, visibility }: { prop: DatabaseProperty; visibility: PropertyVisibility }) => {
      const { pageVisibility: _old, ...rest } = prop.config;
      const config = visibility === "always" ? rest : { ...rest, pageVisibility: visibility };
      return api(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { config } });
    },
    onMutate: ({ prop, visibility }) =>
      qc.setQueryData<RowData>(key, (d) =>
        d ? { ...d, properties: d.properties.map((p) => (p.id === prop.id ? { ...p, config: { ...p.config, pageVisibility: visibility } } : p)) } : d,
      ),
    onError: (err) => alert(err instanceof Error ? err.message : String(err)),
    // Every row of the database shows it the same way.
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["database-row"] }), qc.invalidateQueries({ queryKey: ["database"] })]),
  });

  if (!q.data || mode === "hidden") return null;
  const { properties, row, role, people, related, rollupTargets } = q.data;
  // A row locked on its own keeps its cells too.
  const editable = atLeast(role, "editor") && !locked;
  const { shown, more } = splitRowProperties(
    properties.filter((p) => p.type !== "title"),
    row.values,
  );

  const createOption = (prop: DatabaseProperty) => async (name: string): Promise<SelectOption> => {
    const options = prop.config.options ?? [];
    const o = newOption(name, options);
    await api(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { config: { ...prop.config, options: [...options, o] } } });
    await qc.invalidateQueries({ queryKey: key });
    return o;
  };

  const reorderOptions = (prop: DatabaseProperty) => (options: SelectOption[]) =>
    void api(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { config: { ...prop.config, options } } }).then(() => qc.invalidateQueries({ queryKey: key }));

  const line = (p: DatabaseProperty) => (
    <div key={p.id} className="flex items-start gap-2" data-row-property={p.id}>
      <PropertyLabel prop={p} onOpen={editable ? (anchor) => setMenu({ prop: p, anchor }) : undefined} />
      <div className="min-w-0 flex-1">
        <Cell
          prop={p}
          value={row.values[p.id] ?? null}
          rowId={row.id}
          databaseId={databaseId}
          people={people}
          related={related}
          rollupTarget={rollupTargets[p.id]}
          editable={editable}
          variant="panel"
          onChange={(value) => update.mutate({ propId: p.id, value })}
          onCreateOption={createOption(p)}
          onReorderOptions={editable ? reorderOptions(p) : undefined}
        />
      </div>
    </div>
  );
  const fold = "flex items-center gap-1 rounded px-1 py-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-300";

  // Folded: one line that opens the list for the time the page stays open.
  if (mode === "collapsed" && !expanded)
    return (
      <div className="mt-4 border-b border-neutral-200 pb-2 text-sm dark:border-neutral-800" aria-label={t("row.properties")} data-row-properties="collapsed">
        <button type="button" className={`-ml-1 ${fold}`} onClick={() => setExpanded(true)} aria-expanded={false} data-row-properties-toggle>
          <ChevronRight size={14} /> {t("rowProps.collapsed", { count: shown.length + more.length })}
        </button>
      </div>
    );

  return (
    <div className="mt-4 space-y-0.5 border-b border-neutral-200 pb-4 text-sm dark:border-neutral-800" aria-label={t("row.properties")} data-row-properties={mode}>
      {mode === "collapsed" && (
        <button type="button" className={`-ml-1 ${fold}`} onClick={() => setExpanded(false)} aria-expanded data-row-properties-toggle>
          <ChevronDown size={14} /> {t("rowProps.collapsed", { count: shown.length + more.length })}
        </button>
      )}
      {shown.map(line)}
      {more.length > 0 && (
        <>
          <button type="button" className={`-ml-1 ${fold}`} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen} data-more-properties>
            {moreOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {moreOpen ? t("rowProps.lessProperties") : t("rowProps.moreProperties", { count: more.length })}
          </button>
          {moreOpen && more.map(line)}
        </>
      )}
      <RowStructure databaseId={databaseId} rowId={rowId} />
      {menu && (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={240}>
          <div className="px-2 pb-1 pt-0.5 text-xs font-medium text-neutral-500">{t("rowProps.visibility.title")}</div>
          {PROPERTY_VISIBILITIES.map((v) => {
            const current = (menu.prop.config.pageVisibility ?? "always") === v;
            return (
              <button
                key={v}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  setMenu(null);
                  if (!current) setVisibility.mutate({ prop: menu.prop, visibility: v });
                }}
                data-visibility={v}
              >
                {visibilityLabel(v)}
                {current && <Check size={14} className="text-blue-600" />}
              </button>
            );
          })}
          <p className="px-2 pb-1 pt-1.5 text-xs text-neutral-500">{t("rowProps.visibility.help")}</p>
        </Popover>
      )}
    </div>
  );
}
