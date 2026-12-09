import fs from "node:fs";
import path from "node:path";
import type { PageFonts } from "@nootion/shared";
import type { Db } from "./db/index.js";
import { getInstanceSettings } from "./settings.js";

// The fonts of pages ("Administration › Fonts"): the server's default, and the fonts administrators added. Their files
// live in the data folder's "fonts" directory, saved in backups like the logo.

export const fontsDir = (dataDir: string) => path.join(dataDir, "fonts");

export const FONT_MIME: Record<string, string> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

export const fontUrl = (file: string) => `/api/fonts/${file}`;

/** What pages need to draw their font, signed in or not (public pages too). */
export function getPageFonts(db: Db): PageFonts {
  const s = getInstanceSettings(db);
  return {
    default: s.pageFont,
    fonts: s.customFonts.map((f) => ({ id: f.id, name: f.name, url: f.file ? fontUrl(f.file) : null })),
  };
}

/** Removes font files that no font refers to any more. */
export function removeUnusedFontFiles(dataDir: string, keep: (string | null)[]) {
  const dir = fontsDir(dataDir);
  if (!fs.existsSync(dir)) return;
  const used = new Set(keep.filter(Boolean));
  for (const name of fs.readdirSync(dir)) if (name.startsWith("font-") && !used.has(name)) fs.rmSync(path.join(dir, name), { force: true });
}
