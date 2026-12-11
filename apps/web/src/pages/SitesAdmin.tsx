import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, KeyRound } from "lucide-react";
import { t, type AdminSite, type InstanceSettings } from "@nootion/shared";
import { api } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { pageTitle } from "../lib/tree";
import { ErrorText } from "../components/ui";

const settingsKey = ["admin", "settings"];
const sitesKey = ["admin", "sites"];

/** Administration › Mini-sites: sites on or off, domains of their own on or off, and the sites of the server. */
export function SitesAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: settingsKey, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  const sites = useQuery({ queryKey: sitesKey, queryFn: async () => (await api<{ sites: AdminSite[] }>("/admin/sites")).sites });
  const [error, setError] = useState<unknown>(null);

  const toggle = async (key: "publicSites" | "siteDomains", value: boolean) => {
    setError(null);
    try {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: { [key]: value } });
      qc.setQueryData(settingsKey, res.settings);
      await qc.invalidateQueries({ queryKey: sitesKey });
    } catch (err) {
      setError(err);
    }
  };

  const s = settings.data;
  if (!s) return null;

  return (
    <section data-sites-admin>
      <h2 className="mb-1 text-lg font-semibold">{t("site.adminTitle")}</h2>
      <p className="mb-4 text-sm text-neutral-500">{t("site.adminIntro")}</p>
      <div className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={s.publicSites} onChange={(e) => void toggle("publicSites", e.target.checked)} data-sites-enabled />
          <span>
            <span className="block font-medium">{t("site.adminEnable")}</span>
            <span className="block text-neutral-500">{t("site.adminEnableHelp")}</span>
          </span>
        </label>
        <label className={`flex items-start gap-3 text-sm ${s.publicSites ? "" : "opacity-50"}`}>
          <input
            type="checkbox"
            className="mt-0.5"
            checked={s.siteDomains}
            disabled={!s.publicSites}
            onChange={(e) => void toggle("siteDomains", e.target.checked)}
            data-site-domains-enabled
          />
          <span>
            <span className="block font-medium">{t("site.adminDomains")}</span>
            <span className="block text-neutral-500">{t("site.adminDomainsHelp")}</span>
          </span>
        </label>
        <ErrorText error={error} />

        <div className={`text-sm ${s.publicSites ? "" : "opacity-50"}`}>
          <h3 className="mb-2 font-medium">{t("site.adminList")}</h3>
          {sites.data && !sites.data.length && <p className="text-neutral-500">{t("site.adminNone")}</p>}
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800" data-sites-list>
            {sites.data?.map((site) => (
              <li key={site.pageId} className="flex items-center gap-3 py-2">
                <span className="w-5 shrink-0 text-center">{pageIcon(site.icon) ?? "📄"}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/page/${site.pageId}`} className="block truncate font-medium hover:underline">
                    {pageTitle(site.title)}
                  </Link>
                  <span className="block truncate text-xs text-neutral-500">
                    {site.url}
                    {site.hasPassword && (
                      <>
                        {" · "}
                        <KeyRound size={11} className="inline" /> {t("site.adminPassword")}
                      </>
                    )}
                    {site.expired && <> · {t("site.adminExpired")}</>}
                  </span>
                </div>
                <a
                  href={site.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                  title={t("site.open")}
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
