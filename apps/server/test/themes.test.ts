import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { parseThemeFile, THEME_PRESETS, THEMES_MAX, themeToFile, type CustomTheme } from "@nootion/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

const sepia: CustomTheme = { id: "theme-abc123", name: "Sépia", base: "light", colors: { background: "#F7F1E3", text: "#3d3426", accent: "#b45f2a" } };
const night: CustomTheme = { id: "theme-def456", name: "Nuit", base: "dark", colors: { background: "#0f172a", text: "#e2e8f0", accent: "#38bdf8" } };

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

afterEach(async () => {
  await app.close();
});

describe("colour themes of an account", () => {
  it("start empty, are saved as a whole list, and stay each user's own", async () => {
    expect((await boris.get("/api/account/themes")).json()).toEqual({ themes: [] });
    const res = await boris.request("PUT", "/api/account/themes", { themes: [sepia, night] });
    expect(res.statusCode).toBe(200);
    // Colours are kept in lower case.
    const saved = [{ ...sepia, colors: { ...sepia.colors, background: "#f7f1e3" } }, night];
    expect(res.json().themes).toEqual(saved);
    expect((await boris.get("/api/account/themes")).json().themes).toEqual(saved);
    expect((await alice.get("/api/account/themes")).json().themes).toEqual([]);

    await boris.request("PUT", "/api/account/themes", { themes: [night] });
    expect((await boris.get("/api/account/themes")).json().themes).toEqual([night]);
  });

  it("turn away bad colours, names, ids and too many themes", async () => {
    const bad = (themes: unknown) => boris.request("PUT", "/api/account/themes", { themes }).then((r) => r.statusCode);
    expect(await bad([{ ...sepia, colors: { ...sepia.colors, accent: "red" } }])).toBe(400);
    expect(await bad([{ ...sepia, colors: { ...sepia.colors, text: "#fff;}body{" } }])).toBe(400);
    expect(await bad([{ ...sepia, name: "  " }])).toBe(400);
    expect(await bad([{ ...sepia, base: "sepia" }])).toBe(400);
    expect(await bad([{ ...sepia, id: "../x" }])).toBe(400);
    expect(await bad([sepia, { ...night, id: sepia.id }])).toBe(400);
    expect(await bad(Array.from({ length: THEMES_MAX + 1 }, (_, i) => ({ ...sepia, id: `theme-n${String(i).padStart(5, "0")}` })))).toBe(400);
    expect((await boris.get("/api/account/themes")).json().themes).toEqual([]);
  });

  it("need to be signed in", async () => {
    expect((await new Client(app).get("/api/account/themes")).statusCode).toBe(401);
  });
});

describe("theme files", () => {
  it("export and import back the same theme, without its id", () => {
    const file = themeToFile(night);
    expect(file).toEqual({ format: "nootion-theme", version: 1, name: "Nuit", base: "dark", colors: night.colors });
    expect(parseThemeFile(JSON.stringify(file, null, 2))).toEqual(file);
  });

  it("turn away anything that isn't a theme file", () => {
    expect(parseThemeFile("not json")).toBeNull();
    expect(parseThemeFile("{}")).toBeNull();
    expect(parseThemeFile(JSON.stringify({ ...themeToFile(night), format: "other" }))).toBeNull();
    expect(parseThemeFile(JSON.stringify({ ...themeToFile(night), version: 2 }))).toBeNull();
    expect(parseThemeFile(JSON.stringify({ ...themeToFile(night), colors: { ...night.colors, accent: "url(x)" } }))).toBeNull();
  });

  it("leave unknown keys out", () => {
    expect(parseThemeFile(JSON.stringify({ ...themeToFile(night), extra: "<script>" }))).toEqual(themeToFile(night));
  });

  it("presets are valid themes", () => {
    for (const p of THEME_PRESETS) expect(parseThemeFile(JSON.stringify(themeToFile({ name: p.key, base: p.base, colors: p.colors })))).not.toBeNull();
  });
});
