import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, KeyRound } from "lucide-react";
import { t, type AdminDatabaseForm, type InstanceSettings } from "@nootion/shared";
import { api } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { pageTitle } from "../lib/tree";
import { ErrorText } from "../components/ui";

const settingsKey = ["admin", "settings"];
const formsKey = ["admin", "database-forms"];

/** Administration › Forms: public forms of databases on or off, and the forms of the server. */
export function FormsAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  const forms = useQuery({ queryKey: formsKey, queryFn: async () => (await api<{ forms: AdminDatabaseForm[] }>("/admin/database-forms")).forms });
  const [error, setError] = useState<unknown>(null);

  const toggle = async (value: boolean) => {
    setError(null);
    try {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: { databaseForms: value } });
      qc.setQueryData(settingsKey, res.settings);
    } catch (err) {
      setError(err);
    }
  };

  const s = settings.data;
  if (!s) return null;

  return (
    <section data-forms-admin>
      <h2 className="mb-1 text-lg font-semibold">{t("dbForm.adminTitle")}</h2>
      <p className="mb-4 text-sm text-neutral-500">{t("dbForm.adminIntro")}</p>
      <div className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={s.databaseForms} onChange={(e) => void toggle(e.target.checked)} data-forms-enabled />
          <span>
            <span className="block font-medium">{t("dbForm.adminEnable")}</span>
            <span className="block text-neutral-500">{t("dbForm.adminEnableHelp")}</span>
          </span>
        </label>
        <ErrorText error={error} />

        <div className={`text-sm ${s.databaseForms ? "" : "opacity-50"}`}>
          <h3 className="mb-2 font-medium">{t("dbForm.adminList")}</h3>
          {forms.data && !forms.data.length && <p className="text-neutral-500">{t("dbForm.adminNone")}</p>}
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800" data-forms-list>
            {forms.data?.map((form) => (
              <li key={form.databaseId} className="flex items-center gap-3 py-2">
                <span className="w-5 shrink-0 text-center">{pageIcon(form.icon) ?? "🗂️"}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/page/${form.databaseId}`} className="block truncate font-medium hover:underline">
                    {pageTitle(form.title)}
                  </Link>
                  <span className="block truncate text-xs text-neutral-500">
                    {t("dbForm.responses", { count: form.responses })} · {t("dbForm.adminBy", { name: form.author })}
                    {!form.accepting && <> · {t("dbForm.adminClosed")}</>}
                    {form.hasPassword && (
                      <>
                        {" · "}
                        <KeyRound size={11} className="inline" /> {t("site.adminPassword")}
                      </>
                    )}
                    {form.expired && <> · {t("site.adminExpired")}</>}
                  </span>
                </div>
                <a
                  href={form.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                  title={t("dbForm.open")}
                >
                  <ExternalLink size={16} />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
