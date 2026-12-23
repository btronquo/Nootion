import { useSyncExternalStore } from "react";
import type { PageSummary } from "@nootion/shared";

/** The pages unfolded in the sidebar, remembered on this device. */
const KEY = "nootion-tree-open";
/** Pages deleted since are never folded back: only the last ones unfolded are kept. */
const MAX = 1000;

function read(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

let opened = read();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Folds or unfolds pages of the sidebar. */
export function setTreeOpen(ids: string[], open: boolean) {
  const changed = ids.filter((id) => opened.has(id) !== open);
  if (!changed.length) return;
  const next = new Set(opened);
  for (const id of changed) {
    if (open) next.add(id);
    else next.delete(id);
  }
  opened = new Set([...next].slice(-MAX));
  try {
    localStorage.setItem(KEY, JSON.stringify([...opened]));
  } catch {
    // Private browsing: kept for this visit only.
  }
  listeners.forEach((l) => l());
}

export const isTreeOpen = (id: string) => opened.has(id);
export const useTreeOpen = (id: string) => useSyncExternalStore(subscribe, () => isTreeOpen(id));

/** The pages above one, nearest first; null when it isn't in the list. */
export function ancestorsOf(all: Pick<PageSummary, "id" | "parentId">[], id: string): string[] | null {
  const byId = new Map(all.map((p) => [p.id, p]));
  let page = byId.get(id);
  if (!page) return null;
  const above: string[] = [];
  while (page?.parentId && byId.has(page.parentId) && !above.includes(page.parentId)) {
    above.push(page.parentId);
    page = byId.get(page.parentId);
  }
  return above;
}
