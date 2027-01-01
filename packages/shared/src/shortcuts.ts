import { z } from "zod";

/**
 * The app-wide keyboard shortcuts a person can change (My account › Shortcuts). Those of the editor stay as they are.
 * A shortcut is written "Mod+Shift+K": modifiers first (Mod is Ctrl, or ⌘ on a Mac), then the key, as `shortcutKey` names it.
 */
export const SHORTCUT_IDS = ["search", "sidebar", "journal", "capture"] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];

export const DEFAULT_SHORTCUTS: Record<ShortcutId, string> = {
  search: "Mod+K",
  sidebar: "Mod+\\",
  // Control on a Mac too, as ⌘⌥J opens the browser's console there.
  journal: "Ctrl+Alt+J",
  capture: "Mod+Alt+N",
};

const MODIFIERS = ["Mod", "Ctrl", "Alt", "Shift", "Meta"] as const;
type Modifier = (typeof MODIFIERS)[number];

/** A shortcut, or "" for none. It needs a modifier other than Shift, or a function key, not to get in the way of typing. */
export const shortcutSchema = z
  .string()
  .max(40)
  .refine((s) => s === "" || parseShortcut(s) !== null);

/** The shortcuts changed from the defaults; a missing one keeps its default. */
export const shortcutsSchema = z.object(Object.fromEntries(SHORTCUT_IDS.map((id) => [id, shortcutSchema.optional()]))).strict() as z.ZodType<
  Partial<Record<ShortcutId, string>>
>;

export interface ParsedShortcut {
  mods: Set<Modifier>;
  key: string;
}

export function parseShortcut(s: string): ParsedShortcut | null {
  const parts = s.split("+");
  // "Mod++" is Mod and the "+" key.
  if (s.endsWith("++")) parts.splice(parts.length - 2, 2, "+");
  const key = parts.pop();
  if (!key) return null;
  const mods = new Set<Modifier>();
  for (const p of parts) {
    if (!(MODIFIERS as readonly string[]).includes(p) || mods.has(p as Modifier)) return null;
    mods.add(p as Modifier);
  }
  if (mods.has("Mod") && (mods.has("Ctrl") || mods.has("Meta"))) return null;
  const fn = /^F([1-9]|1[0-9])$/.test(key);
  if (!fn && (key.length !== 1 || ![...mods].some((m) => m !== "Shift"))) return null;
  return { mods, key };
}

/** The shortcut of each action, the person's or the default; a clash leaves the later one without a shortcut. */
export function resolveShortcuts(custom: Partial<Record<ShortcutId, string>> | null | undefined): Record<ShortcutId, string> {
  const out = { ...DEFAULT_SHORTCUTS, ...(custom ?? {}) };
  const seen = new Set<string>();
  for (const id of SHORTCUT_IDS) {
    if (!out[id]) continue;
    if (seen.has(out[id])) out[id] = "";
    else seen.add(out[id]);
  }
  return out;
}

/** The key of a keyboard event, as shortcuts name it: a letter or digit in capitals, whatever the modifiers. */
export function shortcutKey(e: { key: string; code: string }): string {
  if (/^[a-z0-9]$/i.test(e.key)) return e.key.toUpperCase();
  // With Alt (Option on a Mac) or Shift the key is another character: the letter or digit of its place is kept.
  const place = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code);
  if (place) return place[1] ?? place[2];
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

type KeyEvent = { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean };

/** The shortcut a key press makes ("Mod+Shift+P"), or null while only modifiers are held or when it can't be one. */
export function shortcutFromEvent(e: KeyEvent, mac: boolean): string | null {
  if (["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"].includes(e.key)) return null;
  const mods: string[] = [];
  if (mac ? e.metaKey : e.ctrlKey) mods.push("Mod");
  if (mac ? e.ctrlKey : e.metaKey) mods.push(mac ? "Ctrl" : "Meta");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  const s = [...mods, shortcutKey(e)].join("+");
  return parseShortcut(s) ? s : null;
}

/** Whether a key press is this shortcut. */
export function matchesShortcut(shortcut: string, e: KeyEvent, mac: boolean): boolean {
  const p = parseShortcut(shortcut);
  if (!p) return false;
  const ctrl = p.mods.has("Ctrl") || (!mac && p.mods.has("Mod"));
  const meta = p.mods.has("Meta") || (mac && p.mods.has("Mod"));
  if (e.ctrlKey !== ctrl || e.metaKey !== meta || e.altKey !== p.mods.has("Alt")) return false;
  const key = shortcutKey(e);
  // Shift is part of typing some characters ("?", "\" on some layouts): it counts only for letters, digits and F keys.
  if (/^([A-Z0-9]|F\d+)$/.test(p.key) && e.shiftKey !== p.mods.has("Shift")) return false;
  if (!/^([A-Z0-9]|F\d+)$/.test(p.key) && p.mods.has("Shift") && !e.shiftKey) return false;
  return key === p.key;
}

/** How a shortcut shows: "Ctrl Shift P", or "⌘⇧P" on a Mac. */
export function shortcutLabel(shortcut: string, mac: boolean): string {
  const p = parseShortcut(shortcut);
  if (!p) return "";
  const names: Record<Modifier, [string, string]> = {
    Mod: ["Ctrl", "⌘"],
    Ctrl: ["Ctrl", "⌃"],
    Meta: ["Win", "⌘"],
    Alt: ["Alt", "⌥"],
    Shift: ["Shift", "⇧"],
  };
  const order: Modifier[] = mac ? ["Ctrl", "Alt", "Shift", "Mod", "Meta"] : ["Mod", "Ctrl", "Meta", "Alt", "Shift"];
  const mods = order.filter((m) => p.mods.has(m)).map((m) => names[m][mac ? 1 : 0]);
  return mac ? mods.join("") + p.key : [...mods, p.key].join(" ");
}

/** Shortcuts of the editor and of text boxes that an app-wide one would get in the way of. */
export const RESERVED_SHORTCUTS = ["A", "B", "C", "D", "E", "I", "U", "V", "X", "Y", "Z", "Shift+Z", "Shift+H", "Shift+S"].map((k) => `Mod+${k}`);
