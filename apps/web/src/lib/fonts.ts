import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { effectiveFont, fontStack, uploadedFontFamily, type PageFonts } from "@nootion/shared";
import { api } from "./api";

// The fonts of pages: the server's default and the fonts administrators added ("Administration › Fonts").
// Uploaded fonts are declared once for the whole app (@font-face), and the browser fetches a file only when a page uses it.

export const fontsKey = ["fonts"];

const STYLE_ID = "nootion-page-fonts";

function declare(fonts: PageFonts) {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  // Names and addresses come from the server, already limited to safe characters.
  style.textContent = fonts.fonts
    .filter((f) => f.url)
    .map((f) => `@font-face { font-family: "${uploadedFontFamily(f.id)}"; src: url("${f.url}"); font-display: swap; }`)
    .join("\n");
}

/** The server's fonts; undefined until known (pages show Sans meanwhile). */
export function usePageFonts(): PageFonts | undefined {
  const query = useQuery({
    queryKey: fontsKey,
    queryFn: async () => (await api<{ fonts: PageFonts }>("/fonts")).fonts,
    staleTime: 5 * 60_000,
  });
  const data = query.data;
  useEffect(() => {
    if (data) declare(data);
  }, [data]);
  return data;
}

/** The CSS font-family of a page, from its own choice (null: the server's default). */
export function usePageFontFamily(choice: string | null | undefined): string {
  const fonts = usePageFonts();
  return fontStack(effectiveFont(choice, fonts), fonts);
}
