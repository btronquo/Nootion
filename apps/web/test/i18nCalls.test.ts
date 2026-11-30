import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "../../../packages/shared/src/i18n/en";

// Texts whose braces are meant to be shown as they are (LaTeX), not filled in.
const LITERAL_BRACES = new Set(["math.hint"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("interface texts", () => {
  it("are given every value they show: no “{name}” left on screen", () => {
    const missing: string[] = [];
    for (const file of sources(join(__dirname, "../src"))) {
      for (const [, key] of readFileSync(file, "utf8").matchAll(/\bt\(\s*"([\w.]+)"\s*\)/g)) {
        const message = en[key as keyof typeof en];
        const text = typeof message === "string" ? message : message ? JSON.stringify(message) : "";
        if (!LITERAL_BRACES.has(key) && /\{\w+\}/.test(text)) missing.push(`${file.split("/src/")[1]}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
