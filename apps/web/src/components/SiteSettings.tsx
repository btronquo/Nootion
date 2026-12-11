import { useEffect, useState } from "react";
import { Copy, ImagePlus, LayoutPanelLeft, Trash2 } from "lucide-react";
import { SITE_DESCRIPTION_MAX, SITE_TITLE_MAX, t, type PublicSiteInfo, type PublicSiteInput, type PublicSitePolicy } from "@nootion/shared";
import { pickFiles, uploadFile } from "../editor/upload";
import { copyText } from "../lib/browser";
import { Button, ErrorText } from "./ui";

const inputClass =
  "w-full min-w-0 rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800";

/** The server's blue, shown in the colour field while the site keeps it. */
const DEFAULT_ACCENT = "#2563eb";

/**
 * The public link published as a mini-site, in the share dialog: on or off, then its title, description, colour,
 * preview image and domain. Each change is saved at once (texts when the field is left).
 */
export function SiteSettings({
  pageId,
  pageTitle,
  site,
  policy,
  onChange,
}: {
  pageId: string;
  pageTitle: string;
  site: PublicSiteInfo;
  policy: PublicSitePolicy;
  onChange: (input: PublicSiteInput) => Promise<unknown>;
}) {
  const [title, setTitle] = useState(site.title ?? "");
  const [description, setDescription] = useState(site.description ?? "");
  const [domain, setDomain] = useState(site.domain ?? "");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setTitle(site.title ?? ""), [site.title]);
  useEffect(() => setDescription(site.description ?? ""), [site.description]);
  useEffect(() => setDomain(site.domain ?? ""), [site.domain]);

  const save = async (input: PublicSiteInput) => {
    setBusy(true);
    setError(null);
    try {
      await onChange(input);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  // Turned off by administrators: a site already made shows as a plain public page; it can still be turned off.
  if (!policy.sites && !site.enabled) return null;

  async function chooseImage() {
    const [file] = await pickFiles("image/png,image/jpeg,image/webp,image/gif");
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const up = await uploadFile(pageId, file);
      await onChange({ imageId: up.id });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800" data-site-settings>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={site.enabled}
          disabled={busy}
          onChange={(e) => void save({ enabled: e.target.checked })}
          data-site-enabled
        />
        <span>
          <span className="flex items-center gap-1.5 font-medium">
            <LayoutPanelLeft size={15} /> {t("site.enable")}
          </span>
          <span className="block text-xs text-neutral-500">{policy.sites ? t("site.enableHelp") : t("site.offHelp")}</span>
        </span>
      </label>

      {site.enabled && policy.sites && (
        <div className="space-y-3 pl-6">
          {site.domain && policy.domains && (
            <div className="flex items-center gap-2 rounded-md bg-neutral-100 p-2 dark:bg-neutral-800" data-site-url>
              <code className="flex-1 break-all">{site.url}</code>
              <Button variant="ghost" onClick={async () => setCopied(await copyText(site.url))} title={t("common.copy")}>
                <Copy size={16} /> {copied ? t("common.copied") : ""}
              </Button>
            </div>
          )}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{t("site.title")}</span>
            <input
              className={inputClass}
              value={title}
              maxLength={SITE_TITLE_MAX}
              placeholder={pageTitle || t("common.untitled")}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() !== (site.title ?? "") && void save({ title: title.trim() || null })}
              data-site-title-input
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{t("site.description")}</span>
            <textarea
              className={`${inputClass} resize-y`}
              rows={2}
              value={description}
              maxLength={SITE_DESCRIPTION_MAX}
              placeholder={t("site.descriptionPlaceholder")}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => description.trim() !== (site.description ?? "") && void save({ description: description.trim() || null })}
              data-site-description
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">{t("site.accent")}</span>
            <input
              type="color"
              value={site.accent ?? DEFAULT_ACCENT}
              disabled={busy}
              onChange={(e) => void save({ accent: e.target.value })}
              className="h-7 w-10 cursor-pointer rounded border border-neutral-300 bg-transparent dark:border-neutral-700"
              aria-label={t("site.accent")}
              data-site-accent
            />
            {site.accent && (
              <button
                type="button"
                className="text-xs text-neutral-500 underline hover:text-neutral-800 dark:hover:text-neutral-200"
                onClick={() => void save({ accent: null })}
              >
                {t("site.accentDefault")}
              </button>
            )}
          </div>

          <div className="space-y-1">
            <span className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">{t("site.image")}</span>
            <div className="flex items-center gap-3">
              {site.imageUrl ? (
                <img
                  src={site.imageUrl.replace(/^\/api\/public\/[^/]+\/attachments\//, "/api/attachments/")}
                  alt=""
                  className="h-14 w-24 rounded border border-neutral-200 object-cover dark:border-neutral-700"
                  data-site-image
                />
              ) : (
                <span className="flex h-14 w-24 items-center justify-center rounded border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700">
                  {t("site.noImage")}
                </span>
              )}
              <div className="flex flex-col items-start gap-1">
                <Button variant="ghost" disabled={busy} onClick={() => void chooseImage()} data-site-image-pick>
                  <ImagePlus size={15} /> {t("site.imagePick")}
                </Button>
                {site.imageId && (
                  <Button variant="ghost" disabled={busy} onClick={() => void save({ imageId: null })}>
                    <Trash2 size={15} /> {t("site.imageRemove")}
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-neutral-500">{t("site.imageHelp")}</p>
          </div>

          {policy.domains && (
            <form
              className="space-y-1"
              onSubmit={(e) => {
                e.preventDefault();
                void save({ domain: domain.trim() || null });
              }}
            >
              <span className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">{t("site.domain")}</span>
              <div className="flex gap-2">
                <input className={inputClass} value={domain} placeholder="docs.example.org" onChange={(e) => setDomain(e.target.value)} data-site-domain />
                <Button type="submit" disabled={busy || domain.trim() === (site.domain ?? "")}>
                  {t("common.save")}
                </Button>
              </div>
              <p className="text-xs text-neutral-500">{t("site.domainHelp")}</p>
            </form>
          )}
        </div>
      )}
      <ErrorText error={error} />
    </div>
  );
}
