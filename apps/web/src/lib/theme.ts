import { useSyncExternalStore } from "react";
import { customThemeSchema, type CustomTheme } from "@nootion/shared";
import { themeVariables } from "./themeColors";

export type ThemeChoice = "system" | "light" | "dark";

const KEY = "nootion-theme";
/** The colour theme in use on this device: a copy of it, so that it applies at once on the next visit, before anything loads. */
const COLOR_KEY = "nootion-color-theme";
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

/** Saved per browser, so each device can have its own choice. */
export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // Storage blocked: follow the system.
  }
  return "system";
}

/** Light, dark or system, with the default colours: a colour theme in use is put aside. */
export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Applied for this visit only.
  }
  setColorTheme(null);
}

let colorTheme: CustomTheme | null = readColorTheme();
/** A theme being changed in the editor: shown on the whole page until saved or given up. */
let preview: Pick<CustomTheme, "base" | "colors"> | null = null;
const listeners = new Set<() => void>();

function readColorTheme(): CustomTheme | null {
  try {
    const raw = localStorage.getItem(COLOR_KEY);
    if (!raw) return null;
    const parsed = customThemeSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The colour theme in use on this device, or null for the default colours. */
export function getColorTheme() {
  return colorTheme;
}

export function useColorTheme(): CustomTheme | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => colorTheme,
  );
}

/** Puts a colour theme in use on this device (null: back to the default colours). */
export function setColorTheme(theme: CustomTheme | null) {
  colorTheme = theme;
  try {
    if (theme) localStorage.setItem(COLOR_KEY, JSON.stringify(theme));
    else localStorage.removeItem(COLOR_KEY);
  } catch {
    // Applied for this visit only.
  }
  listeners.forEach((l) => l());
  applyTheme();
}

/** Keeps the copy of the theme in use up to date with the account's list: changed there, or deleted (from another device too). */
export function syncColorTheme(themes: CustomTheme[]) {
  if (!colorTheme) return;
  const current = themes.find((th) => th.id === colorTheme!.id) ?? null;
  if (JSON.stringify(current) !== JSON.stringify(colorTheme)) setColorTheme(current);
}

/** Shows colours on the whole page without saving them (null: back to the theme in use). */
export function previewColorTheme(theme: Pick<CustomTheme, "base" | "colors"> | null) {
  preview = theme;
  applyTheme();
}

const STYLE_ID = "nt-color-theme";

export function applyTheme(choice = getTheme()) {
  const custom = preview ?? colorTheme;
  const dark = custom ? custom.base === "dark" : choice === "dark" || (choice === "system" && prefersDark.matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  // Native controls (scrollbars, date pickers) follow the theme too.
  root.style.colorScheme = dark ? "dark" : "light";
  // The theme's shades, as CSS variables over Tailwind's: put aside while printing, on white paper.
  let style = document.getElementById(STYLE_ID);
  if (custom) {
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    const vars = Object.entries(themeVariables(custom.base, custom.colors))
      .map(([k, v]) => `${k}:${v};`)
      .join("");
    style.textContent = `:root:not([data-printing]){${vars}}`;
  } else style?.remove();
  // The phone's status bar matches the page.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute("media");
    m.setAttribute("content", custom ? custom.colors.background : dark ? "#171717" : "#ffffff");
  });
}

export function initTheme() {
  applyTheme();
  prefersDark.addEventListener("change", () => applyTheme());
}
