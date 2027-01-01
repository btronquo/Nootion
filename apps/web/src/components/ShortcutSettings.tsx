import { useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  DEFAULT_SHORTCUTS,
  RESERVED_SHORTCUTS,
  SHORTCUT_IDS,
  resolveShortcuts,
  shortcutFromEvent,
  shortcutLabel,
  t,
  type ShortcutId,
} from "@nootion/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { isMac, setRecordingShortcut } from "../lib/shortcuts";
import { ErrorText } from "./ui";

const ACTION_LABELS: Record<ShortcutId, () => string> = {
  search: () => t("shortcuts.action.search"),
  sidebar: () => t("shortcuts.action.sidebar"),
  journal: () => t("shortcuts.action.journal"),
  capture: () => t("shortcuts.action.capture"),
};

/** My account › Shortcuts: the app-wide shortcuts, each changed by pressing the new keys. */
export function ShortcutSettings() {
  const { user, refresh } = useSession();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<unknown>(null);
  if (!user) return null;
  const custom = user.shortcuts ?? {};
  const shortcuts = resolveShortcuts(custom);
  const mac = isMac();

  function record(id: ShortcutId | null) {
    setRecording(id);
    setRecordingShortcut(id !== null);
  }

  async function save(next: Partial<Record<ShortcutId, string>>) {
    setError(null);
    try {
      await api("/auth/me", { method: "PATCH", body: { shortcuts: next } });
      await refresh();
    } catch (err) {
      setError(err);
    }
  }

  function onKeyDown(id: ShortcutId, e: React.KeyboardEvent) {
    if (e.key === "Tab") {
      record(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey) return record(null);
    if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      record(null);
      void save({ ...custom, [id]: "" });
      return;
    }
    const pressed = shortcutFromEvent(e.nativeEvent, mac);
    if (!pressed) {
      if (!["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"].includes(e.key)) setError(t("shortcuts.invalid"));
      return;
    }
    if (RESERVED_SHORTCUTS.includes(pressed)) {
      setError(t("shortcuts.reserved", { keys: shortcutLabel(pressed, mac) }));
      return;
    }
    const other = SHORTCUT_IDS.find((o) => o !== id && shortcuts[o] === pressed);
    if (other) {
      setError(t("shortcuts.taken", { keys: shortcutLabel(pressed, mac), action: ACTION_LABELS[other]() }));
      return;
    }
    record(null);
    void save({ ...custom, [id]: pressed });
  }

  const changed = SHORTCUT_IDS.some((id) => custom[id] !== undefined);
  const usesPrint = SHORTCUT_IDS.some((id) => shortcuts[id] === "Mod+P");
  return (
    <div data-shortcut-settings>
      <p className="mb-3 text-sm text-neutral-500">{t("shortcuts.intro")}</p>
      <div className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {SHORTCUT_IDS.map((id) => {
          const label = shortcutLabel(shortcuts[id], mac);
          const isCustom = custom[id] !== undefined && custom[id] !== DEFAULT_SHORTCUTS[id];
          return (
            <div key={id} className="flex items-center gap-2 px-3 py-2 text-sm" data-shortcut={id}>
              <span className="min-w-0 flex-1">{ACTION_LABELS[id]()}</span>
              {isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...custom };
                    delete next[id];
                    void save(next);
                  }}
                  className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
                  title={t("shortcuts.reset", { keys: shortcutLabel(DEFAULT_SHORTCUTS[id], mac) })}
                  aria-label={t("shortcuts.reset", { keys: shortcutLabel(DEFAULT_SHORTCUTS[id], mac) })}
                  data-shortcut-reset
                >
                  <RotateCcw size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={() => record(recording === id ? null : id)}
                onKeyDown={recording === id ? (e) => onKeyDown(id, e) : undefined}
                onBlur={() => recording === id && record(null)}
                aria-label={`${ACTION_LABELS[id]()}: ${label || t("shortcuts.none")}`}
                title={t("shortcuts.change")}
                className={`min-w-32 rounded-md border px-2 py-1 text-center font-mono text-xs ${recording === id ? "border-blue-500 text-blue-600 ring-2 ring-blue-500/30 dark:text-blue-400" : "border-neutral-300 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"}`}
                data-shortcut-button
              >
                {recording === id ? t("shortcuts.press") : label || t("shortcuts.none")}
              </button>
            </div>
          );
        })}
      </div>
      {recording && <p className="mt-2 text-xs text-neutral-500">{t("shortcuts.recordHint")}</p>}
      {usesPrint && <p className="mt-2 text-xs text-neutral-500">{t("shortcuts.printNote")}</p>}
      <ErrorText error={error} />
      {changed && (
        <button
          type="button"
          onClick={() => void save({})}
          className="mt-3 text-sm text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline dark:hover:text-neutral-200"
          data-shortcuts-reset-all
        >
          {t("shortcuts.resetAll")}
        </button>
      )}
    </div>
  );
}
