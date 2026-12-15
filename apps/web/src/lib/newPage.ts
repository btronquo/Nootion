import { useCallback } from "react";
import { api } from "./api";
import { useSession } from "./session";

/**
 * Pages this person has just created, until they open: the page (or a row's side peek) then puts the cursor in its
 * title, its text selected, so that typing names it (My account › Appearance, "Name a page as soon as it's created").
 */
const created = new Set<string>();

/** Remembers a page just created, so that it opens ready to be named. */
export function markNewPage(id: string) {
  created.add(id);
}

/** Whether the page was just created by this person: true once only, the first time it opens. */
export function takeNewPage(id: string): boolean {
  return created.delete(id);
}

/** The person's choice: on until they turn it off. */
export function useNameNewPages() {
  const { user, refresh } = useSession();
  const enabled = user?.nameNewPages !== false;
  const setEnabled = useCallback(
    async (on: boolean) => {
      await api("/auth/me", { method: "PATCH", body: { nameNewPages: on } });
      await refresh();
    },
    [refresh],
  );
  return { enabled, setEnabled };
}

/** Puts the cursor in a title field and selects its text, so that typing replaces it. */
export function focusTitle(el: HTMLTextAreaElement | HTMLInputElement | null) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.select();
}
