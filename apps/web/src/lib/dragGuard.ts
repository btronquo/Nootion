/**
 * Keeps the browser from opening a link dragged from the app itself.
 *
 * The sidebar's rows (pages, favorites) can be dragged, and they hold a link: the browser then puts that link's
 * address in the drag. Dropped where nothing takes it, the browser opens that address as if it had been typed,
 * which loads the whole app again. On a phone a tap that moves a little, or a long press, can start such a drag
 * (Firefox for Android does), so a tap on a sidebar entry sometimes reloaded the app instead of opening the page.
 */

/** Data a dragged link carries: its address. */
const LINK_TYPES = ["text/uri-list", "text/x-moz-url"];

/** Whether a drag with these data types would make the browser open an address when dropped where nothing takes it. */
export function opensAddressOnDrop(types: readonly string[], fromApp: boolean): boolean {
  if (types.some((type) => type.startsWith("application/x-nootion-"))) return true;
  return fromApp && types.some((type) => LINK_TYPES.includes(type));
}

let installed = false;

export function installDragGuard(target: Window = window) {
  if (installed) return;
  installed = true;
  // Whether the drag going on started in this page (a link of the app), rather than in another window.
  let fromApp = false;
  target.addEventListener("dragstart", () => (fromApp = true), true);
  target.addEventListener("dragend", () => (fromApp = false), true);

  const guard = (e: DragEvent) => {
    // Something in the page took it (a list being reordered, the editor): nothing to do.
    if (e.defaultPrevented || !e.dataTransfer) return;
    if (!opensAddressOnDrop(Array.from(e.dataTransfer.types), fromApp)) return;
    e.preventDefault();
    if (e.type === "dragover") e.dataTransfer.dropEffect = "none";
    else fromApp = false;
  };
  // Bubbling, on the window: after every drop zone of the page has had its say.
  target.addEventListener("dragover", guard);
  target.addEventListener("drop", guard);
}
