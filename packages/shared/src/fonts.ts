import { z } from "zod";

// The fonts of pages: three built in, and fonts administrators add for the whole server ("Administration › Fonts").
// The server picks the default of every page; each page may choose its own (page menu › Font).

export const BUILTIN_FONTS = ["sans", "serif", "mono"] as const;
export type BuiltinFont = (typeof BUILTIN_FONTS)[number];

/** The id of a font added by administrators. */
export const CUSTOM_FONT_ID = /^font-[a-f0-9]{16}$/;

/** A font of pages: a built-in one, or a font added by administrators (by its id). */
export const fontIdSchema = z.string().regex(/^(sans|serif|mono|font-[a-f0-9]{16})$/);
/** A page's own font; null follows the server's default. */
export const pageFontSchema = fontIdSchema.nullable();

/** The longest name of a custom font. */
export const FONT_NAME_MAX = 60;
/** The largest font file accepted, in bytes. */
export const FONT_MAX_BYTES = 5 * 1024 * 1024;
/** How many fonts administrators may add. */
export const CUSTOM_FONTS_MAX = 30;
/** The file types accepted for a font, for the file picker. */
export const FONT_FILE_TYPES = ".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf";

/** A font name: letters, digits, spaces and a few signs, so that it can go as is in a CSS font-family. */
export const fontNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(FONT_NAME_MAX)
  .regex(/^[\p{L}\p{N} ._-]+$/u);

/** A font added by administrators: an uploaded file, or a font installed on the readers' computers (no file). */
export const customFontSchema = z.object({
  id: z.string().regex(CUSTOM_FONT_ID),
  name: fontNameSchema,
  /** The file, in the data folder's "fonts" directory; null for a font installed on computers, found by its name. */
  file: z
    .string()
    .regex(/^font-[a-f0-9]{16}\.(woff2|woff|ttf|otf)$/)
    .nullable(),
});
export type CustomFont = z.infer<typeof customFontSchema>;

/** "Add a font installed on computers": its name only. */
export const localFontInput = z.object({ name: fontNameSchema });
/** Renames a custom font. */
export const renameFontInput = z.object({ name: fontNameSchema });
/** The server's default font of pages. */
export const defaultFontInput = z.object({ font: fontIdSchema });

/** What every page (public ones too) needs to draw its font. */
export interface PageFonts {
  /** The font of pages that don't choose their own. */
  default: string;
  /** The fonts added by administrators. `url`: their file; null for a font installed on computers. */
  fonts: { id: string; name: string; url: string | null }[];
}

const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const STACKS: Record<BuiltinFont, string> = {
  sans: SANS,
  serif: 'ui-serif, Charter, "Iowan Old Style", Georgia, Cambria, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
};

const isBuiltin = (id: string): id is BuiltinFont => (BUILTIN_FONTS as readonly string[]).includes(id);

/** The CSS family of an uploaded font: its own name, so that it doesn't clash with a font of the computer. */
export const uploadedFontFamily = (id: string) => `nootion-${id}`;

/**
 * The font a page shows: its own if it still exists, else the server's default (Sans if that one was removed).
 * A custom font removed by administrators falls back the same way.
 */
export function effectiveFont(choice: string | null | undefined, fonts: PageFonts | undefined): string {
  const known = (id: string | null | undefined): id is string => !!id && (isBuiltin(id) || !!fonts?.fonts.some((f) => f.id === id));
  if (known(choice)) return choice;
  if (known(fonts?.default)) return fonts.default;
  return "sans";
}

/** The CSS font-family of a font (built in or custom). */
export function fontStack(id: string, fonts: PageFonts | undefined): string {
  if (isBuiltin(id)) return STACKS[id];
  const font = fonts?.fonts.find((f) => f.id === id);
  if (!font) return SANS;
  return `"${font.url ? uploadedFontFamily(font.id) : font.name}", ${SANS}`;
}

/** The type of a font file, from its first bytes (not from its name or what the browser claims). */
export function fontFileExtension(head: Uint8Array): "woff2" | "woff" | "ttf" | "otf" | null {
  if (head.length < 4) return null;
  const tag = String.fromCharCode(head[0]!, head[1]!, head[2]!, head[3]!);
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "otf";
  if (tag === "true" || (head[0] === 0 && head[1] === 1 && head[2] === 0 && head[3] === 0)) return "ttf";
  return null;
}
