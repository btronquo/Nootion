import { LIBRARY_ICON_PREFIX } from "@nootion/shared";

/**
 * The built-in library of neutral icons (callout icons). Its drawings are in their own file, loaded the first time
 * one is shown or the picker opens.
 */
let loading: Promise<Map<string, string>> | null = null;
export const loadLibraryIcons = () => (loading ??= import("./libraryIcons.data").then((m) => new Map(m.LIBRARY_ICONS)));

/** The icon as an SVG file to use in CSS (`mask-image`): its strokes take the color of the text. */
export const libraryIconCss = (body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`,
  )}")`;

let sheet: CSSStyleSheet | null = null;
const styled = new Set<string>();

/**
 * Makes callouts with this library icon draw it: one CSS rule per icon, added once the library is loaded. The callout
 * itself stays as it is (its icon is drawn before its text, as an emoji is), so nothing in the page has to wait.
 */
export function styleCalloutIcon(name: string) {
  if (typeof document === "undefined" || styled.has(name)) return;
  styled.add(name);
  void loadLibraryIcons().then((icons) => {
    const body = icons.get(name);
    if (!body) return;
    if (!sheet) {
      const el = document.createElement("style");
      el.dataset.calloutIcons = "";
      document.head.append(el);
      sheet = el.sheet;
    }
    sheet?.insertRule(`.callout[data-emoji="${LIBRARY_ICON_PREFIX}${name}"]{--callout-icon:${libraryIconCss(body)}}`);
  });
}
