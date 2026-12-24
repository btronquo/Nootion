import { useSyncExternalStore } from "react";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { CONTENT_VERSION, OUTDATED_APP_CLOSE_CODE } from "@nootion/shared";

/**
 * Address of the live editing server. It says which blocks this app knows (CONTENT_VERSION): a server updated since
 * the app was loaded refuses it, as the app would delete from the pages the blocks it doesn't know.
 */
export function collabUrl(): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/collab?cv=${CONTENT_VERSION}`;
}

let outdated = false;
const listeners = new Set<() => void>();

/**
 * Listens for the server refusing this app as too old. Then the provider stops trying again, and every editor of the
 * app stops editing until the page is reloaded (useAppOutdated). Returns what stops listening.
 */
export function watchOutdated(provider: HocuspocusProvider): () => void {
  const onClose = ({ event }: { event?: { code?: number } }) => {
    if (event?.code !== OUTDATED_APP_CLOSE_CODE) return;
    provider.disconnect();
    if (outdated) return;
    outdated = true;
    listeners.forEach((l) => l());
  };
  provider.on("close", onClose);
  return () => provider.off("close", onClose);
}

/** Whether the server was updated since this app was loaded: its pages can't be edited until it is reloaded. */
export function useAppOutdated(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => outdated,
  );
}
