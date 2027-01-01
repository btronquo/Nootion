import { useEffect, useRef } from "react";
import { matchesShortcut, resolveShortcuts, shortcutLabel, type ShortcutId } from "@nootion/shared";

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** The shortcuts in use, the account's (My account › Shortcuts) or the defaults, read when a key is pressed. */
let current = resolveShortcuts(null);
/** Set while a shortcut is being typed in the settings, so that it doesn't run. */
let recording = false;

export function setCustomShortcuts(custom: Partial<Record<ShortcutId, string>> | null | undefined) {
  current = resolveShortcuts(custom);
}

export function setRecordingShortcut(on: boolean) {
  recording = on;
}

export const currentShortcut = (id: ShortcutId) => current[id];

/** How the shortcut of an action shows ("Ctrl K", "⌘K"), or "" when it has none. */
export const shortcutText = (id: ShortcutId) => shortcutLabel(current[id], isMac());

/** Runs `run` when the action's shortcut is pressed, anywhere in the app. */
export function useShortcut(id: ShortcutId, run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  }, [run]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (recording || e.repeat || !current[id] || !matchesShortcut(current[id], e, isMac())) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id]);
}
