import { z } from "zod";

// Colour themes that each user makes (My account › Themes): a base (light or dark) and a few colours,
// from which the whole interface is coloured. Saved on the account, and shared as small JSON files.

/** What a theme file says it is, so that any other JSON file is turned away on import. */
export const THEME_FILE_FORMAT = "nootion-theme";
export const THEME_FILE_VERSION = 1;
/** How many themes one account keeps. */
export const THEMES_MAX = 30;
export const THEME_NAME_MAX = 60;
/** The largest theme file accepted on import, in bytes (a theme is a few hundred). */
export const THEME_FILE_MAX_BYTES = 20 * 1024;

/** A colour as #rrggbb. */
export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((s) => s.toLowerCase());

export const THEME_BASES = ["light", "dark"] as const;
export type ThemeBase = (typeof THEME_BASES)[number];

/** The colours a theme sets. Everything else (borders, hovers, muted text, the shades of the accent) comes from them. */
export const themeColorsSchema = z.object({
  /** The page's background. */
  background: hexColorSchema,
  /** The text. */
  text: hexColorSchema,
  /** Links, the selection, buttons that stand out, the focus ring. */
  accent: hexColorSchema,
});
export type ThemeColors = z.infer<typeof themeColorsSchema>;

export const themeNameSchema = z.string().trim().min(1).max(THEME_NAME_MAX);

/** A theme as an account keeps it. */
export const customThemeSchema = z.object({
  id: z.string().regex(/^theme-[a-z0-9]{6,32}$/),
  name: themeNameSchema,
  base: z.enum(THEME_BASES),
  colors: themeColorsSchema,
});
export type CustomTheme = z.infer<typeof customThemeSchema>;

/** Saving the account's themes: the whole list, in order. */
export const saveThemesInput = z
  .object({ themes: z.array(customThemeSchema).max(THEMES_MAX) })
  .refine((v) => new Set(v.themes.map((th) => th.id)).size === v.themes.length, { message: "duplicate id" });

/** A theme file, as exported and imported: no id, which the importing account gives. Unknown keys are left out. */
export const themeFileSchema = z.object({
  format: z.literal(THEME_FILE_FORMAT),
  version: z.literal(THEME_FILE_VERSION),
  name: themeNameSchema,
  base: z.enum(THEME_BASES),
  colors: themeColorsSchema,
});
export type ThemeFile = z.infer<typeof themeFileSchema>;

export function themeToFile(theme: Pick<CustomTheme, "name" | "base" | "colors">): ThemeFile {
  return { format: THEME_FILE_FORMAT, version: THEME_FILE_VERSION, name: theme.name, base: theme.base, colors: { ...theme.colors } };
}

/**
 * A file name for an exported theme: its name in plain letters (accents dropped, other signs turned into spaces),
 * since some browsers turn away a downloaded file's name with other characters. The name itself stays whole in the file.
 */
export function themeFileName(name: string) {
  const base =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9._ -]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "") || "theme";
  return `${base}.nootion-theme.json`;
}

/** Reads a theme file's text; null when it isn't one. */
export function parseThemeFile(text: string): ThemeFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = themeFileSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Ready-made themes to start from: copied into the account, then changed at will. */
export type ThemePresetKey = "sepia" | "mint" | "lavender" | "midnight" | "forest" | "plum";
export const THEME_PRESETS: { key: ThemePresetKey; base: ThemeBase; colors: ThemeColors }[] = [
  { key: "sepia", base: "light", colors: { background: "#f7f1e3", text: "#3d3426", accent: "#b45f2a" } },
  { key: "mint", base: "light", colors: { background: "#f1f8f4", text: "#1d3329", accent: "#11845b" } },
  { key: "lavender", base: "light", colors: { background: "#f6f4fb", text: "#2b2540", accent: "#7c4ddb" } },
  { key: "midnight", base: "dark", colors: { background: "#0f172a", text: "#e2e8f0", accent: "#38bdf8" } },
  { key: "forest", base: "dark", colors: { background: "#14201a", text: "#e3eee6", accent: "#5fc48b" } },
  { key: "plum", base: "dark", colors: { background: "#1f1b2e", text: "#ece8f7", accent: "#ff79c6" } },
];
