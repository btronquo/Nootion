import { describe, expect, it } from "vitest";
import { hexToOklab, themeVariables } from "../src/lib/themeColors";
import { themeFileName } from "@nootion/shared";

const parse = (v: string) =>
  v
    .match(/^oklab\(([\d.]+) (-?[\d.]+) (-?[\d.]+)\)$/)!
    .slice(1)
    .map(Number);

describe("theme colours", () => {
  it("reads #rrggbb as OKLab", () => {
    expect(hexToOklab("#ffffff")[0]).toBeCloseTo(1, 3);
    expect(hexToOklab("#000000")[0]).toBeCloseTo(0, 3);
  });

  it("a light theme puts the background on white and the text on neutral-900, greys in between", () => {
    const vars = themeVariables("light", { background: "#f7f1e3", text: "#3d3426", accent: "#b45f2a" });
    expect(parse(vars["--color-white"]!)[0]).toBeCloseTo(hexToOklab("#f7f1e3")[0], 3);
    expect(parse(vars["--color-neutral-900"]!)[0]).toBeCloseTo(hexToOklab("#3d3426")[0], 3);
    const L = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((s) => parse(vars[`--color-neutral-${s}`]!)[0]!);
    for (let i = 1; i < L.length; i++) expect(L[i]!).toBeLessThan(L[i - 1]!);
  });

  it("a dark theme puts the background on neutral-900 and the text on neutral-100", () => {
    const vars = themeVariables("dark", { background: "#0f172a", text: "#e2e8f0", accent: "#38bdf8" });
    expect(parse(vars["--color-neutral-900"]!)[0]).toBeCloseTo(hexToOklab("#0f172a")[0], 3);
    expect(parse(vars["--color-neutral-100"]!)[0]).toBeCloseTo(hexToOklab("#e2e8f0")[0], 3);
    // "White" (buttons, text on the accent) is the lightest of all.
    expect(parse(vars["--color-white"]!)[0]).toBeGreaterThan(parse(vars["--color-neutral-50"]!)[0]!);
  });

  it("the accent is blue-600, with lighter and darker shades of its hue around it", () => {
    const vars = themeVariables("light", { background: "#ffffff", text: "#171717", accent: "#b45f2a" });
    const [L, a, b] = hexToOklab("#b45f2a");
    const [l6, a6, b6] = parse(vars["--color-blue-600"]!);
    expect(l6).toBeCloseTo(L, 3);
    expect(a6).toBeCloseTo(a, 3);
    expect(b6).toBeCloseTo(b, 3);
    expect(parse(vars["--color-blue-50"]!)[0]).toBeGreaterThan(0.95);
    expect(parse(vars["--color-blue-950"]!)[0]).toBeLessThan(0.3);
  });

  it("only gives colours as oklab(), so nothing else can get into the page's CSS", () => {
    for (const v of Object.values(themeVariables("dark", { background: "#123456", text: "#abcdef", accent: "#ff0000" })))
      expect(v).toMatch(/^oklab\([\d. -]+\)$/);
  });

  it("names the exported file after the theme", () => {
    expect(themeFileName("Sépia")).toBe("Sepia.nootion-theme.json");
    expect(themeFileName("Forêt d'automne 🍂")).toBe("Foret d automne.nootion-theme.json");
    expect(themeFileName('a/b:c*"')).toBe("a b c.nootion-theme.json");
    expect(themeFileName("  ")).toBe("theme.nootion-theme.json");
  });
});
