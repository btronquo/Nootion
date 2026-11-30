import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { t, type CoverSearchSettings, type CoverSearchSettingsInput } from "@nootion/shared";
import { api } from "../lib/api";
import { Button, ErrorText } from "../components/ui";

const key = ["admin", "cover-search"];
const input =
  "min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

const KEYED = [
  { id: "unsplash", name: "Unsplash", site: "https://unsplash.com/developers" },
  { id: "pexels", name: "Pexels", site: "https://www.pexels.com/api/" },
] as const;

/** Photo libraries offered in the cover picker: Openverse (no key), Unsplash and Pexels (a key of the administrator's). */
export function CoverSearchAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: key, queryFn: async () => (await api<{ settings: CoverSearchSettings }>("/admin/cover-search")).settings });
  const [keys, setKeys] = useState({ unsplash: "", pexels: "" });
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const s = settings.data;
  if (!s) return null;

  async function save(patch: Partial<CoverSearchSettingsInput>) {
    setError(null);
    setSaved(false);
    try {
      const res = await api<{ settings: CoverSearchSettings }>("/admin/cover-search", {
        method: "PUT",
        body: { openverse: s!.openverse, allowNonCommercial: s!.allowNonCommercial, ...patch },
      });
      qc.setQueryData(key, res.settings);
      await qc.invalidateQueries({ queryKey: ["covers", "sources"] });
      setSaved(true);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <section data-cover-search-admin>
      <h2 className="mb-1 text-lg font-semibold">{t("coverAdmin.title")}</h2>
      <p className="mb-4 text-sm text-neutral-500">{t("coverAdmin.help")}</p>
      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={s.openverse} onChange={(e) => void save({ openverse: e.target.checked })} />
          <span>
            <span className="block font-medium">{t("coverAdmin.openverse")}</span>
            <span className="block text-neutral-500">{t("coverAdmin.openverseHelp")}</span>
          </span>
        </label>
        {s.openverse && (
          <label className="ml-6 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={s.allowNonCommercial} onChange={(e) => void save({ allowNonCommercial: e.target.checked })} />
            <span>
              <span className="block font-medium">{t("coverAdmin.nonCommercial")}</span>
              <span className="block text-neutral-500">{t("coverAdmin.nonCommercialHelp")}</span>
            </span>
          </label>
        )}
        {KEYED.map(({ id, name, site }) => (
          <div key={id} className="text-sm" data-cover-key={id}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="font-medium">{name}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${s[id] ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"}`}
              >
                {s[id] && <Check size={12} />} {s[id] ? t("coverAdmin.keySet") : t("coverAdmin.keyMissing")}
              </span>
            </div>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!keys[id].trim()) return;
                void save({ [`${id}Key`]: keys[id].trim() }).then(() => setKeys((k) => ({ ...k, [id]: "" })));
              }}
            >
              <input
                type="password"
                autoComplete="off"
                className={input}
                value={keys[id]}
                placeholder={s[id] ? t("coverAdmin.keyKeep") : t("coverAdmin.keyPlaceholder", { name })}
                aria-label={t("coverAdmin.keyPlaceholder", { name })}
                onChange={(e) => setKeys((k) => ({ ...k, [id]: e.target.value }))}
              />
              <Button type="submit" disabled={!keys[id].trim()}>
                {t("common.save")}
              </Button>
              {s[id] && (
                <Button type="button" variant="ghost" onClick={() => void save({ [`${id}Key`]: null })}>
                  {t("coverAdmin.removeKey")}
                </Button>
              )}
            </form>
            <p className="mt-1 text-xs text-neutral-500">
              {t("coverAdmin.keyHelp", { name })}{" "}
              <a href={site} target="_blank" rel="noopener noreferrer" className="underline">
                {site.replace(/^https:\/\//, "")}
              </a>
            </p>
          </div>
        ))}
      </div>
      {saved && (
        <p className="mt-3 flex items-center gap-1 text-sm text-green-600">
          <Check size={14} /> {t("coverAdmin.saved")}
        </p>
      )}
      <ErrorText error={error} />
    </section>
  );
}
