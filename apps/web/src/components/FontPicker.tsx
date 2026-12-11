import { BUILTIN_FONTS, effectiveFont, fontStack, t, type PageFonts } from "@nootion/shared";

/** The label of a font: "Sans", "Serif", "Mono" or the name administrators gave it. */
export function fontLabel(id: string, fonts: PageFonts | undefined): string {
  if (id === "sans") return t("fonts.sans");
  if (id === "serif") return t("fonts.serif");
  if (id === "mono") return t("fonts.mono");
  return fonts?.fonts.find((f) => f.id === id)?.name ?? t("fonts.sans");
}

/**
 * Tiles with "Ag" drawn in each font: the built-in ones, then those added by administrators.
 * `withDefault`: a first tile that follows the server's default (value null).
 */
export function FontTiles({
  value,
  fonts,
  withDefault,
  onChange,
  disabled,
}: {
  value: string | null;
  fonts: PageFonts | undefined;
  withDefault?: boolean;
  onChange: (font: string | null) => void;
  disabled?: boolean;
}) {
  const choices: { id: string | null; label: string; family: string; hint?: string }[] = [];
  if (withDefault) {
    const def = effectiveFont(null, fonts);
    choices.push({ id: null, label: t("fonts.default"), family: fontStack(def, fonts), hint: t("fonts.defaultHint", { font: fontLabel(def, fonts) }) });
  }
  for (const id of [...BUILTIN_FONTS, ...(fonts?.fonts.map((f) => f.id) ?? [])])
    choices.push({ id, label: fontLabel(id, fonts), family: fontStack(id, fonts) });
  // A page whose font was removed shows the default one, and so does its tile.
  const selected = withDefault && value !== null && effectiveFont(value, fonts) !== value ? null : value;

  return (
    <div role="radiogroup" aria-label={t("fonts.title")} className="grid grid-cols-3 gap-1.5" data-font-tiles>
      {choices.map((c) => {
        const on = c.id === selected;
        return (
          <button
            key={c.id ?? "default"}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            title={c.hint ?? c.label}
            onClick={() => onChange(c.id)}
            data-font={c.id ?? "default"}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg border px-1.5 py-2 transition-colors duration-[var(--nt-dur-fast)] disabled:opacity-50 ${
              on
                ? "border-blue-500 bg-blue-50 text-blue-700 ring-1 ring-blue-500 dark:bg-blue-950/50 dark:text-blue-300"
                : "border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            }`}
          >
            <span className="text-2xl leading-tight" style={{ fontFamily: c.family }}>
              Ag
            </span>
            <span className={`w-full truncate text-center text-xs ${on ? "" : "text-neutral-500"}`}>{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}
