import type { ThemeBase, ThemeColors } from "@nootion/shared";

// Turns a theme's few colours into the shades the interface is drawn with.
// The interface uses Tailwind's grey ("neutral") and blue scales; a theme gives each shade a new value,
// as CSS variables on the page, so that every class (and every dark: variant) follows without being touched.
// The shades are worked out in OKLab, where equal steps look equal, keeping the steps of the default scales.

type Lab = [number, number, number];

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function hexToOklab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const r = srgbToLinear(((n >> 16) & 255) / 255);
  const g = srgbToLinear(((n >> 8) & 255) / 255);
  const b = srgbToLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const round = (x: number, d = 4) => Number(x.toFixed(d));
const css = ([L, a, b]: Lab) => `oklab(${round(Math.min(1, Math.max(0, L)))} ${round(a)} ${round(b)})`;
const mix = (from: Lab, to: Lab, f: number): Lab => [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f];

export const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

/** Lightness of Tailwind's neutral scale, from 50 to 950. */
const NEUTRAL_L = [0.985, 0.97, 0.922, 0.87, 0.708, 0.556, 0.439, 0.371, 0.269, 0.205, 0.145];
/** Lightness and chroma of Tailwind's blue scale, from 50 to 950 (600 is the one buttons and links use). */
const BLUE_L = [0.97, 0.932, 0.882, 0.809, 0.707, 0.623, 0.546, 0.488, 0.424, 0.379, 0.282];
const BLUE_C = [0.014, 0.032, 0.059, 0.093, 0.165, 0.214, 0.245, 0.243, 0.199, 0.146, 0.091];

/**
 * How far each grey goes from the background (0) to the text (1).
 * In a light theme the page is white and the text neutral-900; in a dark one the page is neutral-900 and the text neutral-100.
 * Shades past either end go a little further, as in the default scale.
 */
function greyStep(base: ThemeBase, L: number) {
  return base === "light" ? (1 - L) / (1 - NEUTRAL_L[9]!) : (L - NEUTRAL_L[9]!) / (NEUTRAL_L[1]! - NEUTRAL_L[9]!);
}

/** The CSS variables a theme sets, by name. */
export function themeVariables(base: ThemeBase, colors: ThemeColors): Record<string, string> {
  const bg = hexToOklab(colors.background);
  const fg = hexToOklab(colors.text);
  const vars: Record<string, string> = {};
  SHADES.forEach((shade, i) => {
    vars[`--color-neutral-${shade}`] = css(mix(bg, fg, greyStep(base, NEUTRAL_L[i]!)));
  });
  // "White" is the page in a light theme, and the lightest grey (buttons, text on the accent) in a dark one.
  vars["--color-white"] = css(mix(bg, fg, greyStep(base, 1)));

  return { ...vars, ...accentVariables(colors.accent) };
}

/** The shades of an accent colour, over Tailwind's blue (buttons, links, selections): themes and mini-sites. */
export function accentVariables(accent: string): Record<string, string> {
  const vars: Record<string, string> = {};
  // The accent takes the place of blue-600; the other shades keep blue's steps around it, in the accent's hue.
  const [aL, aa, ab] = hexToOklab(accent);
  const aC = Math.hypot(aa, ab);
  const hue = Math.atan2(ab, aa);
  const lightest = Math.max(aL, BLUE_L[0]!);
  const darkest = Math.min(aL, BLUE_L[10]!);
  SHADES.forEach((shade, i) => {
    const l = BLUE_L[i]!;
    const L =
      l >= BLUE_L[6]!
        ? aL + ((l - BLUE_L[6]!) / (BLUE_L[0]! - BLUE_L[6]!)) * (lightest - aL)
        : aL - ((BLUE_L[6]! - l) / (BLUE_L[6]! - BLUE_L[10]!)) * (aL - darkest);
    const C = aC * (BLUE_C[i]! / BLUE_C[6]!);
    vars[`--color-blue-${shade}`] = css([L, C * Math.cos(hue), C * Math.sin(hue)]);
  });
  return vars;
}
