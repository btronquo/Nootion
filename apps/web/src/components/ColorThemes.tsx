import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import {
  parseThemeFile,
  t,
  THEME_FILE_MAX_BYTES,
  THEME_NAME_MAX,
  THEME_PRESETS,
  THEMES_MAX,
  themeFileName,
  themeToFile,
  type CustomTheme,
  type ThemeBase,
  type ThemeColors,
} from "@nootion/shared";
import { api } from "../lib/api";
import { previewColorTheme, setColorTheme, syncColorTheme, useColorTheme } from "../lib/theme";
import { pickFiles } from "../editor/upload";
import { Button, CancelButton, ErrorText, Field, Modal } from "./ui";
import { askConfirm } from "../lib/confirm";

// My account › Themes: the colour themes the user makes, puts in use on this device, and shares as files.

const KEY = ["account-themes"];

/** The default colours, to start a new theme from. */
const DEFAULT_COLORS: Record<ThemeBase, ThemeColors> = {
  light: { background: "#ffffff", text: "#171717", accent: "#2563eb" },
  dark: { background: "#171717", text: "#f5f5f5", accent: "#3b82f6" },
};

const newId = () => `theme-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function useThemes() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => api<{ themes: CustomTheme[] }>("/account/themes").then((r) => r.themes) });
  // The theme in use on this device follows what the account has (changed or deleted elsewhere).
  useEffect(() => {
    if (query.data) syncColorTheme(query.data);
  }, [query.data]);
  const save = async (themes: CustomTheme[]) => {
    const saved = await api<{ themes: CustomTheme[] }>("/account/themes", { method: "PUT", body: { themes } }).then((r) => r.themes);
    qc.setQueryData(KEY, saved);
    syncColorTheme(saved);
    return saved;
  };
  return { themes: query.data, save };
}

/** A small picture of the theme: its page, a few lines of text and the accent. */
function ThemeSwatch({ base, colors }: { base: ThemeBase; colors: ThemeColors }) {
  return (
    <span
      aria-hidden
      className="flex h-14 w-full flex-col justify-center gap-1.5 overflow-hidden rounded-md border px-3"
      style={{ background: colors.background, borderColor: `color-mix(in oklab, ${colors.background}, ${colors.text} 15%)` }}
      data-base={base}
    >
      <span className="h-1.5 w-2/3 rounded-full" style={{ background: colors.text }} />
      <span className="h-1.5 w-1/2 rounded-full" style={{ background: `color-mix(in oklab, ${colors.background}, ${colors.text} 45%)` }} />
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-8 rounded-sm" style={{ background: colors.accent }} />
        <span className="h-1.5 w-6 rounded-full" style={{ background: colors.accent, opacity: 0.5 }} />
      </span>
    </span>
  );
}

function exportTheme(theme: CustomTheme) {
  const blob = new Blob([JSON.stringify(themeToFile(theme), null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = themeFileName(theme.name);
  // In the page while clicked: some browsers (and the desktop app) only take the file name then.
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ColorThemes() {
  const { themes, save } = useThemes();
  const active = useColorTheme();
  const [editing, setEditing] = useState<CustomTheme | "new" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!themes) return null;
  const full = themes.length >= THEMES_MAX;

  async function importFiles() {
    setError(null);
    setNotice(null);
    const files = await pickFiles(".json,application/json");
    if (!files.length) return;
    const added: CustomTheme[] = [];
    const refused: string[] = [];
    for (const file of files) {
      const parsed = file.size <= THEME_FILE_MAX_BYTES ? parseThemeFile(await file.text()) : null;
      if (!parsed) refused.push(file.name);
      else added.push({ id: newId(), name: parsed.name, base: parsed.base, colors: parsed.colors });
    }
    if (themes!.length + added.length > THEMES_MAX) return setError(new Error(t("themes.tooMany", { max: THEMES_MAX })));
    try {
      if (added.length) {
        await save([...themes!, ...added]);
        // The last theme imported is put in use, to see it at once.
        setColorTheme(added[added.length - 1]!);
      }
      if (refused.length) setError(new Error(t("themes.notAThemeFile", { files: refused.join(", ") })));
      else setNotice(t("themes.imported", { count: added.length }));
    } catch (err) {
      setError(err);
    }
  }

  async function remove(theme: CustomTheme) {
    if (!(await askConfirm(t("themes.confirmDelete", { name: theme.name }), { danger: true }))) return;
    setError(null);
    try {
      await save(themes!.filter((th) => th.id !== theme.id));
    } catch (err) {
      setError(err);
    }
  }

  const card = (selected: boolean) =>
    `flex w-full flex-col gap-2 rounded-lg border p-2 text-left text-sm transition-colors ${selected ? "border-blue-500 ring-2 ring-blue-500/30" : "border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/60"}`;
  const iconButton =
    "rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40";

  return (
    <div data-color-themes>
      <p className="mb-3 text-sm text-neutral-600 dark:text-neutral-400">{t("themes.help")}</p>
      <div role="radiogroup" aria-label={t("themes.title")} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <button role="radio" aria-checked={!active} onClick={() => setColorTheme(null)} className={card(!active)}>
          <span className="flex h-14 w-full overflow-hidden rounded-md border border-neutral-200 dark:border-neutral-700" aria-hidden>
            {/* The default colours themselves, not the theme's shades. */}
            <span className="flex-1" style={{ background: DEFAULT_COLORS.light.background }} />
            <span className="flex-1" style={{ background: DEFAULT_COLORS.dark.background }} />
          </span>
          <span className="flex items-center gap-1 px-1 font-medium">
            {!active && <Check size={14} className="text-blue-600 dark:text-blue-400" />}
            {t("themes.default")}
          </span>
        </button>
        {themes.map((theme) => {
          const selected = active?.id === theme.id;
          return (
            <div key={theme.id} className={card(selected)} data-theme-card={theme.id}>
              <button role="radio" aria-checked={selected} onClick={() => setColorTheme(theme)} className="flex flex-col gap-2 text-left outline-none">
                <ThemeSwatch base={theme.base} colors={theme.colors} />
                <span className="flex min-w-0 items-center gap-1 px-1 font-medium">
                  {selected && <Check size={14} className="shrink-0 text-blue-600 dark:text-blue-400" />}
                  <span className="truncate">{theme.name}</span>
                </span>
              </button>
              <span className="flex items-center justify-between px-1 text-xs text-neutral-500">
                {theme.base === "dark" ? t("account.themeDark") : t("account.themeLight")}
                <span className="flex items-center">
                  <button type="button" className={iconButton} title={t("themes.edit")} aria-label={t("themes.edit")} onClick={() => setEditing(theme)}>
                    <Pencil size={14} />
                  </button>
                  <button type="button" className={iconButton} title={t("themes.export")} aria-label={t("themes.export")} onClick={() => exportTheme(theme)}>
                    <Download size={14} />
                  </button>
                  <button type="button" className={iconButton} title={t("themes.delete")} aria-label={t("themes.delete")} onClick={() => void remove(theme)}>
                    <Trash2 size={14} />
                  </button>
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={full}
          onClick={() => setEditing("new")}
          title={full ? t("themes.tooMany", { max: THEMES_MAX }) : undefined}
        >
          <Plus size={16} /> {t("themes.new")}
        </Button>
        <Button type="button" variant="ghost" disabled={full} onClick={() => void importFiles()}>
          <Upload size={16} /> {t("themes.import")}
        </Button>
      </div>
      <ErrorText error={error} />
      {notice && <p className="text-sm text-neutral-600 dark:text-neutral-400">{notice}</p>}
      {editing && (
        <ThemeEditor
          theme={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (theme) => {
            const exists = themes.some((th) => th.id === theme.id);
            await save(exists ? themes.map((th) => (th.id === theme.id ? theme : th)) : [...themes, theme]);
            setColorTheme(theme);
          }}
        />
      )}
    </div>
  );
}

const COLOR_FIELDS: (keyof ThemeColors)[] = ["background", "text", "accent"];

function ColorField({ name, value, onChange }: { name: keyof ThemeColors; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const label = t(`themes.color_${name}`);
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          aria-label={label}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-md border border-neutral-300 bg-transparent p-0.5 dark:border-neutral-700"
          data-color={name}
        />
        <input
          value={text}
          aria-label={`${label} (hex)`}
          spellCheck={false}
          maxLength={7}
          onChange={(e) => {
            setText(e.target.value);
            const v = e.target.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setText(value)}
          className="w-full min-w-0 rounded-md border border-neutral-300 bg-white px-2 py-2 font-mono text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
        />
      </div>
    </div>
  );
}

function ThemeEditor({ theme, onClose, onSave }: { theme: CustomTheme | null; onClose: () => void; onSave: (theme: CustomTheme) => Promise<void> }) {
  const [name, setName] = useState(theme?.name ?? t("themes.newName"));
  const [base, setBase] = useState<ThemeBase>(theme?.base ?? "light");
  const [colors, setColors] = useState<ThemeColors>(theme?.colors ?? DEFAULT_COLORS.light);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const closeRef = useRef<(() => void) | null>(null);

  // The whole page shows the theme while it is being changed; closing puts back the theme in use.
  useEffect(() => {
    previewColorTheme({ base, colors });
  }, [base, colors]);
  useEffect(() => () => previewColorTheme(null), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({ id: theme?.id ?? newId(), name: name.trim(), base, colors });
      closeRef.current?.();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const baseButton = (b: ThemeBase) =>
    `flex-1 rounded-md border px-3 py-2 text-sm ${base === b ? "border-blue-500 ring-2 ring-blue-500/30" : "border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"}`;

  return (
    <Modal title={theme ? t("themes.editTitle") : t("themes.newTitle")} onClose={onClose} closeRef={closeRef} wide>
      <form onSubmit={submit} className="space-y-4" data-theme-editor>
        <Field label={t("themes.name")} value={name} maxLength={THEME_NAME_MAX} required onChange={(e) => setName(e.target.value)} />
        <div>
          <span className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t("themes.startFrom")}</span>
          <div className="flex flex-wrap gap-2">
            {THEME_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                title={t(`themes.preset_${p.key}`)}
                aria-label={t(`themes.preset_${p.key}`)}
                onClick={() => {
                  setBase(p.base);
                  setColors(p.colors);
                  if (!theme && (name === t("themes.newName") || THEME_PRESETS.some((q) => name === t(`themes.preset_${q.key}`))))
                    setName(t(`themes.preset_${p.key}`));
                }}
                className="flex h-8 w-12 items-center justify-center rounded-md border border-neutral-300 outline-none hover:scale-105 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:border-neutral-700"
                style={{ background: p.colors.background }}
                data-preset={p.key}
              >
                <span className="h-3 w-3 rounded-full" style={{ background: p.colors.accent }} />
                <span className="ml-1 h-1.5 w-3 rounded-full" style={{ background: p.colors.text }} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">{t("themes.base")}</span>
          <div role="radiogroup" aria-label={t("themes.base")} className="flex gap-2">
            {(["light", "dark"] as const).map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={base === b}
                className={baseButton(b)}
                onClick={() => {
                  if (b === base) return;
                  setBase(b);
                  // The default colours of the other base, unless colours were already chosen.
                  if (JSON.stringify(colors) === JSON.stringify(DEFAULT_COLORS[base])) setColors(DEFAULT_COLORS[b]);
                }}
              >
                {b === "dark" ? t("account.themeDark") : t("account.themeLight")}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-neutral-500">{t("themes.baseHelp")}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {COLOR_FIELDS.map((f) => (
            <ColorField key={f} name={f} value={colors[f]} onChange={(v) => setColors((c) => ({ ...c, [f]: v }))} />
          ))}
        </div>
        <p className="text-xs text-neutral-500">{t("themes.previewHelp")}</p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <CancelButton onClose={onClose} />
          <Button type="submit" disabled={busy || !name.trim()}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
