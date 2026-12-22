/**
 * What the Nootion app for Android adds to a server's pages (apps/desktop/src-tauri/src/lib.rs): it has no menu
 * bar to go back to its server picker, so the web app shows a "Switch server" button instead. Undefined in a
 * browser and in the desktop app, which has its menu.
 */
interface NootionApp {
  switchServer: () => void;
}

export function switchServerAction(): (() => void) | undefined {
  const app = (window as { nootionApp?: NootionApp }).nootionApp;
  return typeof app?.switchServer === "function" ? () => app.switchServer() : undefined;
}
