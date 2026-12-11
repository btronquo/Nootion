import { useCallback } from "react";
import { api } from "./api";
import { useSession } from "./session";

/** The local graph of a page: the pages around it, up to `depth` links away. */
export const localGraphPath = (pageId: string, depth = 1) => `/graph?page=${pageId}${depth !== 1 ? `&depth=${depth}` : ""}`;

/** Whether "Local graph" is offered in the page menus and the palette (on until turned off), and a way to change it. */
export function useLocalGraph() {
  const { user, refresh } = useSession();
  const enabled = !!user && user.localGraph !== false && user.role !== "guest";
  const setEnabled = useCallback(
    async (on: boolean) => {
      await api("/auth/me", { method: "PATCH", body: { localGraph: on } });
      await refresh();
    },
    [refresh],
  );
  return { enabled, setEnabled };
}
