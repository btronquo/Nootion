import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, FileUp, Monitor, Trash2 } from "lucide-react";
import { FONT_FILE_TYPES, FONT_MAX_BYTES, FONT_NAME_MAX, fontStack, t, type PageFonts } from "@nootion/shared";
import { api, ApiError } from "../lib/api";
import { fontsKey, usePageFonts } from "../lib/fonts";
import { pickFiles } from "../editor/upload";
import { FontTiles } from "../components/FontPicker";
import { Button, ErrorText } from "../components/ui";

const input =
  "min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

/** The fonts of pages: the default of every page, and fonts added for the whole server (a file, or a font of the computers). */
export function FontsAdmin() {
  const qc = useQueryClient();
  const fonts = usePageFonts();
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localName, setLocalName] = useState("");

  async function run(action: () => Promise<{ fonts: PageFonts }>) {
    setError(null);
    setSaved(false);
    try {
      qc.setQueryData(fontsKey, (await action()).fonts);
      setSaved(true);
      return true;
    } catch (err) {
      setError(err);
      return false;
    }
  }

  async function upload() {
    const [file] = await pickFiles(FONT_FILE_TYPES);
    if (!file) return;
    setSaved(false);
    if (file.size > FONT_MAX_BYTES) return setError(new Error(t("error.fontTooLarge")));
    setBusy(true);
    await run(async () => {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/fonts", { method: "POST", body: form, credentials: "same-origin" });
      const data = await res.json();
      if (!res.ok) throw new ApiError(res.status, data.error, data.message);
      return data;
    });
    setBusy(false);
  }

  async function addLocal(e: FormEvent) {
    e.preventDefault();
    const name = localName.trim();
    if (!name) return;
    if (await run(() => api("/admin/fonts/local", { method: "POST", body: { name } }))) setLocalName("");
  }

  if (!fonts) return null;

  return (
    <section data-fonts-admin>
      <h2 className="mb-1 text-lg font-semibold">{t("fonts.adminTitle")}</h2>
      <p className="mb-4 text-sm text-neutral-500">{t("fonts.adminIntro")}</p>
      <div className="space-y-6">
        <div className="text-sm">
          <span className="mb-1 block font-medium">{t("fonts.defaultFont")}</span>
          <span className="mb-2 block text-neutral-500">{t("fonts.defaultFontHelp")}</span>
          <div className="max-w-md">
            <FontTiles
              value={fonts.default}
              fonts={fonts}
              onChange={(font) => font && void run(() => api("/admin/fonts/default", { method: "PUT", body: { font } }))}
            />
          </div>
        </div>

        <div className="text-sm">
          <span className="mb-1 block font-medium">{t("fonts.custom")}</span>
          {fonts.fonts.length === 0 ? (
            <p className="mb-3 text-neutral-500">{t("fonts.none")}</p>
          ) : (
            <ul
              className="mb-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
              data-custom-fonts
            >
              {fonts.fonts.map((f) => (
                <FontRow
                  key={f.id}
                  font={f}
                  fonts={fonts}
                  onRename={(name) => run(() => api(`/admin/fonts/${f.id}`, { method: "PATCH", body: { name } }))}
                  onRemove={() => run(() => api(`/admin/fonts/${f.id}`, { method: "DELETE" }))}
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-start gap-3">
            <Button variant="ghost" onClick={upload} disabled={busy} className="border border-neutral-300 dark:border-neutral-700" data-font-upload>
              <FileUp size={16} /> {busy ? t("common.uploading") : t("fonts.upload")}
            </Button>
            <form onSubmit={addLocal} className="flex min-w-64 flex-1 gap-2">
              <input
                className={input}
                value={localName}
                maxLength={FONT_NAME_MAX}
                placeholder={t("fonts.localPlaceholder")}
                aria-label={t("fonts.localLabel")}
                onChange={(e) => setLocalName(e.target.value)}
                data-font-local-name
              />
              <Button type="submit" variant="ghost" disabled={!localName.trim()} className="border border-neutral-300 dark:border-neutral-700">
                <Monitor size={16} /> {t("fonts.addLocal")}
              </Button>
            </form>
          </div>
          <span className="mt-2 block text-neutral-500">{t("fonts.uploadHelp")}</span>
          <span className="mt-1 block text-neutral-500">{t("fonts.localHelp")}</span>
        </div>

        {saved && (
          <p className="flex items-center gap-1 text-sm text-green-600">
            <Check size={14} /> {t("fonts.saved")}
          </p>
        )}
        <ErrorText error={error} />
      </div>
    </section>
  );
}

function FontRow({
  font,
  fonts,
  onRename,
  onRemove,
}: {
  font: PageFonts["fonts"][number];
  fonts: PageFonts;
  onRename: (name: string) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
}) {
  const [name, setName] = useState(font.name);
  const commit = () => {
    const next = name.trim();
    if (!next || next === font.name) return setName(font.name);
    void onRename(next).then((ok) => ok || setName(font.name));
  };
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-custom-font={font.id}>
      <span className="min-w-0 flex-1 basis-48 truncate text-lg" style={{ fontFamily: fontStack(font.id, fonts) }}>
        {t("fonts.sample")}
      </span>
      <div className="flex w-56 shrink-0 flex-col items-start gap-1">
        <input
          className="w-full rounded border border-transparent bg-transparent px-2 py-0.5 text-sm hover:border-neutral-300 focus:border-blue-500 focus:outline-none dark:hover:border-neutral-700"
          value={name}
          maxLength={FONT_NAME_MAX}
          aria-label={t("fonts.name")}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <span className="flex flex-wrap gap-1 px-2">
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            {font.url ? (font.url.split(".").pop() ?? "").toUpperCase() : t("fonts.localBadge")}
          </span>
          {fonts.default === font.id && (
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-950 dark:text-blue-300">{t("fonts.defaultBadge")}</span>
          )}
        </span>
      </div>
      <Button variant="danger" onClick={() => void onRemove()} title={t("fonts.remove")} aria-label={t("fonts.remove")}>
        <Trash2 size={15} />
      </Button>
    </li>
  );
}
