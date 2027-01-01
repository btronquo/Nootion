import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { matchesShortcut, parseShortcut, resolveShortcuts, shortcutFromEvent, shortcutLabel } from "@nootion/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

afterEach(async () => {
  await app.close();
});

const key = (k: string, code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) => ({
  key: k,
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe("custom shortcuts", () => {
  it("are kept on the account, only where they differ from the defaults", async () => {
    expect((await alice.get("/api/auth/me")).json().user.shortcuts).toEqual({});
    const res = await alice.patch("/api/auth/me", { shortcuts: { search: "Mod+P", sidebar: "Mod+\\", journal: "" } });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.shortcuts).toEqual({ search: "Mod+P", journal: "" });
    expect((await boris.get("/api/auth/me")).json().user.shortcuts).toEqual({});
    // Sending them again replaces them: what is left out goes back to its default.
    expect((await alice.patch("/api/auth/me", { shortcuts: {} })).json().user.shortcuts).toEqual({});
    // A plain letter, an unknown action or a made-up modifier is refused.
    for (const shortcuts of [{ search: "P" }, { search: "Shift+P" }, { print: "Mod+P" }, { search: "Hyper+P" }, { search: "Mod+Ctrl+P" }]) {
      expect((await alice.patch("/api/auth/me", { shortcuts })).statusCode).toBe(400);
    }
    expect((await alice.patch("/api/auth/me", { shortcuts: { capture: "F2" } })).statusCode).toBe(200);
  });

  it("read key presses whatever the keyboard and the platform", () => {
    expect(parseShortcut("Mod++")?.key).toBe("+");
    expect(shortcutFromEvent(key("p", "KeyP", { ctrlKey: true }), false)).toBe("Mod+P");
    expect(shortcutFromEvent(key("p", "KeyP", { metaKey: true }), true)).toBe("Mod+P");
    // Option changes the character on a Mac: the letter of the key is kept.
    expect(shortcutFromEvent(key("∆", "KeyJ", { ctrlKey: true, altKey: true }), true)).toBe("Ctrl+Alt+J");
    expect(shortcutFromEvent(key("Control", "ControlLeft", { ctrlKey: true }), false)).toBeNull();
    expect(shortcutFromEvent(key("p", "KeyP"), false)).toBeNull();
    // An AZERTY keyboard's A, where QWERTY has its Q, is an A.
    expect(matchesShortcut("Mod+A", key("a", "KeyQ", { ctrlKey: true }), false)).toBe(true);
    expect(matchesShortcut("Mod+K", key("k", "KeyK", { metaKey: true }), true)).toBe(true);
    expect(matchesShortcut("Mod+K", key("k", "KeyK", { ctrlKey: true }), true)).toBe(false);
    expect(matchesShortcut("Mod+K", key("K", "KeyK", { ctrlKey: true, shiftKey: true }), false)).toBe(false);
    expect(matchesShortcut("Mod+\\", key("\\", "Backslash", { ctrlKey: true }), false)).toBe(true);
    expect(matchesShortcut("Ctrl+Alt+J", key("∆", "KeyJ", { ctrlKey: true, altKey: true }), true)).toBe(true);
    expect(shortcutLabel("Mod+Shift+P", false)).toBe("Ctrl Shift P");
    expect(shortcutLabel("Mod+Shift+P", true)).toBe("⇧⌘P");
    expect(shortcutLabel("Ctrl+Alt+J", true)).toBe("⌃⌥J");
  });

  it("leave a clash without a shortcut", () => {
    expect(resolveShortcuts({ journal: "Mod+K" })).toMatchObject({ search: "Mod+K", journal: "" });
    expect(resolveShortcuts({ search: "Mod+P", journal: "Mod+K" })).toMatchObject({ search: "Mod+P", journal: "Mod+K" });
  });
});
