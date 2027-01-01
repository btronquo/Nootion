import { useState } from "react";
import { CREATABLE_TYPES, t, type DatabaseData, type DatabaseProperty, type PropertyType } from "@nootion/shared";
import { PropertyMenu } from "./PropertyMenu";
import { PropertyIcon } from "./icons";
import { typeLabel } from "./format";
import { useDatabaseList, type useDatabaseActions } from "./hooks";
import { usePluginPropertyTypes } from "../plugins/registry";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { useSession } from "../lib/session";

type Actions = ReturnType<typeof useDatabaseActions>;

/** A name no other column of the database has yet ("Text", "Text 2"…). */
export function uniqueName(data: DatabaseData, base: string) {
  const names = new Set(data.properties.map((p) => p.name));
  let name = base;
  for (let i = 2; names.has(name); i++) name = `${base} ${i}`;
  return name;
}

/**
 * Adds a column: its type first (plugins' types included), then the database for a relation.
 * Shared by the "+" of a table's header and the Properties menu of every view (the only way on a phone).
 */
export function NewPropertyPicker({
  data,
  actions,
  onPicked,
  onAdded,
}: {
  data: DatabaseData;
  actions: Actions;
  /** Called as soon as the column is asked for (to close a menu without waiting for the server). */
  onPicked?: () => void;
  /** Called with the new column (null if it failed) when the server answers. */
  onAdded: (property: DatabaseProperty | null, needsSettings: boolean) => void;
}) {
  const pluginTypes = usePluginPropertyTypes();
  const defaultCurrency = useSession().user?.defaultCurrency;
  const [relation, setRelation] = useState(false);
  const add = async (body: Parameters<Actions["addProperty"]["mutateAsync"]>[0]) => {
    onPicked?.();
    try {
      const { property } = await actions.addProperty.mutateAsync(body);
      // Rollups and formulas need their settings first: open them right away.
      onAdded(property, body.type === "rollup" || body.type === "formula");
    } catch {
      // Shown by the mutation itself.
      onAdded(null, false);
    }
  };
  if (relation)
    return <RelationSetup data={data} onCreate={(databaseId, title, twoWay) => void add({ name: title, type: "relation", config: { databaseId }, twoWay })} />;
  return (
    <div className="max-h-80 overflow-y-auto" data-new-property>
      <div className="px-2 py-1 text-xs text-neutral-500">{t("table.newColumnType")}</div>
      {CREATABLE_TYPES.filter((type) => type !== "plugin").map((type: PropertyType) => (
        <button
          key={type}
          onClick={() => (type === "relation" ? setRelation(true) : void add({ name: uniqueName(data, typeLabel(type)), type }))}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <PropertyIcon type={type} currency={defaultCurrency} size={14} /> {typeLabel(type)}
        </button>
      ))}
      {pluginTypes.map((pt) => (
        <button
          key={`${pt.pluginId}.${pt.id}`}
          title={pt.description}
          data-plugin-type={`${pt.pluginId}.${pt.id}`}
          onClick={() => void add({ name: uniqueName(data, pt.name), type: "plugin", config: { plugin: { id: pt.pluginId, type: pt.id } } })}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <span className="w-3.5 text-center text-xs">{pt.icon}</span> {pt.name}
        </button>
      ))}
    </div>
  );
}

/** The settings of one column (name, type, options, delete), saved as they change. */
export function PropertySettings({
  data,
  prop,
  actions,
  onHide,
  wrapped,
  onWrap,
  frozen,
  onFreeze,
  onInsert,
  onDeleted,
  onDuplicated,
}: {
  data: DatabaseData;
  prop: DatabaseProperty;
  actions: Actions;
  onHide?: () => void;
  /** A table's column: whether its values go on several lines, and the menu item that changes it. */
  wrapped?: boolean;
  onWrap?: (wrap: boolean) => void;
  /** A table's column: whether the columns up to it stay in view, and the item that changes it. */
  frozen?: boolean;
  onFreeze?: (freeze: boolean) => void;
  /** A table's column: adds a column beside it. */
  onInsert?: (side: "left" | "right") => void;
  onDeleted: () => void;
  /** Present: the column can be copied, with its values; called with the copy once made. */
  onDuplicated?: (copy: DatabaseProperty) => void;
}) {
  return (
    <PropertyMenu
      key={prop.id}
      prop={prop}
      properties={data.properties}
      databaseId={data.id}
      onRename={(name) => actions.updateProperty.mutate({ propId: prop.id, name })}
      onChangeType={(type) => actions.updateProperty.mutate({ propId: prop.id, type })}
      onChangeConfig={(config) => actions.updateProperty.mutate({ propId: prop.id, config })}
      onHide={onHide}
      wrapped={wrapped}
      onWrap={onWrap}
      frozen={frozen}
      onFreeze={onFreeze}
      onInsert={onInsert}
      onDuplicate={
        onDuplicated &&
        (() =>
          void actions.duplicateProperty
            .mutateAsync({ propId: prop.id, name: uniqueName(data, t("property.copyName", { name: prop.name }).slice(0, 100)) })
            .then(
              ({ property }) => onDuplicated(property),
              () => undefined,
            ))
      }
      onDelete={() => {
        actions.deleteProperty.mutate(prop.id);
        onDeleted();
      }}
    />
  );
}

function RelationSetup({ data, onCreate }: { data: DatabaseData; onCreate: (databaseId: string, name: string, twoWay: boolean) => void }) {
  const list = useDatabaseList();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const [twoWay, setTwoWay] = useState(true);
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (picked) {
    const self = picked.id === data.id;
    return (
      <div className="space-y-2 p-1">
        <p>
          {t("relation.to")} <span className="font-medium">{pageTitle(picked.title)}</span>
        </p>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={twoWay} onChange={(e) => setTwoWay(e.target.checked)} />
          <span>
            {t("relation.alsoShowIn")} {self ? t("relation.thisDatabase") : <span className="font-medium">{pageTitle(picked.title)}</span>}
            <span className="block text-xs text-neutral-500">{t("relation.twoWayHelp", { name: pageTitle(data.title) })}</span>
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={() => setPicked(null)} className="rounded px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            {t("common.back")}
          </button>
          <button
            onClick={() => onCreate(picked.id, uniqueName(data, pageTitle(picked.title)), twoWay)}
            className="rounded bg-neutral-900 px-3 py-1 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900"
          >
            {t("relation.create")}
          </button>
        </div>
      </div>
    );
  }
  const databases = (list.data ?? []).filter((d) => norm(pageTitle(d.title)).includes(norm(query)));
  return (
    <div>
      <div className="px-2 py-1 text-xs text-neutral-500">{t("relation.which")}</div>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("relation.search")}
        className="mb-1 w-full rounded border border-neutral-200 bg-transparent px-2 py-1.5 outline-none focus:border-neutral-400 dark:border-neutral-700"
      />
      <div className="max-h-64 overflow-y-auto">
        {databases.map((d) => (
          <button
            key={d.id}
            onClick={() => setPicked(d)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <span className="w-4 text-center">{pageIcon(d.icon) ?? "🗃"}</span>
            <span className="truncate">
              {pageTitle(d.title)}
              {d.id === data.id && <span className="text-neutral-400"> ({t("relation.thisDatabase")})</span>}
            </span>
          </button>
        ))}
        {list.data && !databases.length && <p className="px-2 py-1 text-neutral-500">{t("relation.none")}</p>}
      </div>
    </div>
  );
}
