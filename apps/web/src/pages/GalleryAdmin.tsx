import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Download, FileText, FileUp, Trash2 } from "lucide-react";
import { t, TEMPLATE_DESCRIPTION_MAX, TEMPLATE_NAME_MAX, templateFileName, type GalleryTemplate, type InstanceSettings } from "@nootion/shared";
import { api } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { pageTitle } from "../lib/tree";
import { pickFiles } from "../editor/upload";
import { galleryKey, uploadTemplateFile } from "../components/TemplateGallery";
import { Button, ErrorText } from "../components/ui";
import { askConfirm } from "../lib/confirm";

const settingsKey = ["admin", "settings"];
const adminKey = ["admin", "gallery"];
const input =
  "w-full rounded border border-transparent bg-transparent px-2 py-0.5 hover:border-neutral-300 focus:border-blue-500 focus:outline-none dark:hover:border-neutral-700";

/** Administration › Templates: the gallery on or off, the ready-made templates, and the templates of the whole server. */
export function GalleryAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  const list = useQuery({ queryKey: adminKey, queryFn: async () => (await api<{ templates: GalleryTemplate[] }>("/admin/gallery")).templates });
  const server = list.data ?? [];
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await Promise.all([qc.invalidateQueries({ queryKey: galleryKey }), qc.invalidateQueries({ queryKey: adminKey })]);
      return true;
    } catch (err) {
      setError(err);
      return false;
    }
  }

  const toggle = (key: "templateGallery" | "builtinTemplates", value: boolean) =>
    run(async () => {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: { [key]: value } });
      qc.setQueryData(settingsKey, res.settings);
    });

  async function importFile() {
    const [file] = await pickFiles(".json,application/json");
    if (!file) return;
    setBusy(true);
    await run(() => uploadTemplateFile("/admin/gallery/import", file));
    setBusy(false);
  }

  const s = settings.data;
  if (!s) return null;

  return (
    <section data-gallery-admin>
      <h2 className="mb-1 text-lg font-semibold">{t("gallery.adminTitle")}</h2>
      <p className="mb-4 text-sm text-neutral-500">{t("gallery.adminIntro")}</p>
      <div className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={s.templateGallery}
            onChange={(e) => void toggle("templateGallery", e.target.checked)}
            data-gallery-enabled
          />
          <span>
            <span className="block font-medium">{t("gallery.enable")}</span>
            <span className="block text-neutral-500">{t("gallery.enableHelp")}</span>
          </span>
        </label>
        <label className={`flex items-start gap-3 text-sm ${s.templateGallery ? "" : "opacity-50"}`}>
          <input
            type="checkbox"
            className="mt-0.5"
            checked={s.builtinTemplates}
            disabled={!s.templateGallery}
            onChange={(e) => void toggle("builtinTemplates", e.target.checked)}
            data-gallery-builtins
          />
          <span>
            <span className="block font-medium">{t("gallery.builtins")}</span>
            <span className="block text-neutral-500">{t("gallery.builtinsHelp")}</span>
          </span>
        </label>

        <div className={`text-sm ${s.templateGallery ? "" : "opacity-50"}`}>
          <span className="mb-1 block font-medium">{t("gallery.serverTemplates")}</span>
          <span className="mb-3 block text-neutral-500">{t("gallery.serverHelp")}</span>
          {server.length === 0 ? (
            <p className="mb-3 rounded-lg border border-dashed border-neutral-300 px-3 py-4 text-center text-neutral-500 dark:border-neutral-700">
              {t("gallery.serverNone")}
            </p>
          ) : (
            <ul
              className="mb-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
              data-server-templates
            >
              {server.map((tpl) => (
                <ServerTemplateRow
                  key={tpl.id}
                  tpl={tpl}
                  onSave={(patch) => run(() => api(`/admin/gallery/${tpl.id}`, { method: "PATCH", body: patch }))}
                  onRemove={async () => {
                    if (await askConfirm(t("gallery.confirmRemove", { name: pageTitle(tpl.name) }), { danger: true }))
                      void run(() => api(`/admin/gallery/${tpl.id}`, { method: "DELETE" }));
                  }}
                  onError={setError}
                />
              ))}
            </ul>
          )}
          <Button
            variant="ghost"
            onClick={() => void importFile()}
            disabled={busy}
            className="border border-neutral-300 dark:border-neutral-700"
            data-gallery-admin-import
          >
            <FileUp size={16} /> {busy ? t("common.uploading") : t("gallery.adminImport")}
          </Button>
        </div>
        <ErrorText error={error} />
      </div>
    </section>
  );
}

function ServerTemplateRow({
  tpl,
  onSave,
  onRemove,
  onError,
}: {
  tpl: GalleryTemplate;
  onSave: (patch: { name?: string; description?: string }) => Promise<boolean>;
  onRemove: () => void;
  onError: (e: unknown) => void;
}) {
  const [name, setName] = useState(tpl.name);
  const [description, setDescription] = useState(tpl.description);
  const commitName = () => {
    const next = name.trim();
    if (!next || next === tpl.name) return setName(tpl.name);
    void onSave({ name: next }).then((ok) => ok || setName(tpl.name));
  };
  const commitDescription = () => {
    const next = description.trim();
    if (next === tpl.description) return;
    void onSave({ description: next }).then((ok) => ok || setDescription(tpl.description));
  };
  async function download() {
    try {
      const file = await api<{ name: string }>(`/gallery/${tpl.id}/file`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = templateFileName(file.name);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onError(err);
    }
  }
  const iconButton = "rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200";
  return (
    <li className="flex items-start gap-3 px-3 py-2.5" data-server-template={tpl.id}>
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-50 text-xl dark:bg-neutral-800">
        {pageIcon(tpl.icon) ?? "📄"}
      </span>
      <div className="min-w-0 flex-1">
        <input
          className={`${input} -ml-2 font-medium`}
          value={name}
          maxLength={TEMPLATE_NAME_MAX}
          aria-label={t("gallery.name")}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <input
          className={`${input} -ml-2 text-neutral-500`}
          value={description}
          maxLength={TEMPLATE_DESCRIPTION_MAX}
          placeholder={t("gallery.descriptionPlaceholder")}
          aria-label={t("gallery.description")}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={commitDescription}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
          {tpl.contents.slice(0, 4).map((c, i) => (
            <span key={i} className="flex items-center gap-1">
              {c.kind === "database" ? <Database size={11} /> : <FileText size={11} />} {pageTitle(c.title)}
            </span>
          ))}
          {tpl.sourcePageId ? (
            <Link to={`/page/${tpl.sourcePageId}`} className="underline underline-offset-2">
              {t("gallery.openSource")}
            </Link>
          ) : (
            <span>{t("gallery.fromFile")}</span>
          )}
        </span>
      </div>
      <button type="button" className={iconButton} onClick={() => void download()} title={t("gallery.download")} aria-label={t("gallery.download")}>
        <Download size={15} />
      </button>
      <button
        type="button"
        className={`${iconButton} hover:text-red-600`}
        onClick={onRemove}
        title={t("gallery.remove")}
        aria-label={t("gallery.remove")}
        data-server-template-remove
      >
        <Trash2 size={15} />
      </button>
    </li>
  );
}
