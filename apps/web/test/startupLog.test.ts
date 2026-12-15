import { describe, expect, it } from "vitest";
import { appendEntry, gestureKind, startupEntry, type StartupEntry } from "../src/lib/startupLog";

describe("startup log", () => {
  it("notes the state the previous run left", () => {
    const now = Date.parse("2026-12-15T10:00:10Z");
    const entry = startupEntry(
      now,
      { type: "navigate", path: "/page/b", standalone: true },
      { path: "/page/a", left: true, gesture: { kind: "swipe-down", target: "sidebar /page/b", at: now - 300 } },
    );
    expect(entry).toEqual({
      at: "2026-12-15T10:00:10.000Z",
      type: "navigate",
      path: "/page/b",
      standalone: true,
      before: { path: "/page/a", hidden: false, leftNormally: true, gesture: { kind: "swipe-down", target: "sidebar /page/b", msBefore: 300 } },
    });
  });

  it("tells a return from the background", () => {
    const now = 1_000_000;
    const entry = startupEntry(now, { type: "reload", path: "/", standalone: true, discarded: true }, { path: "/page/a", hiddenAt: now - 60_000 });
    expect(entry.before).toEqual({ path: "/page/a", hidden: true, hiddenFor: 60_000, leftNormally: false });
    expect(entry.discarded).toBe(true);
  });

  it("keeps the last twenty, newest first", () => {
    let log: StartupEntry[] = [];
    for (let i = 0; i < 25; i++) log = appendEntry(log, { at: String(i), type: "navigate", path: "/", standalone: false });
    expect(log).toHaveLength(20);
    expect(log[0].at).toBe("24");
  });

  it("names gestures", () => {
    expect(gestureKind(2, 3)).toBe("tap");
    expect(gestureKind(4, 40)).toBe("swipe-down");
    expect(gestureKind(0, -40)).toBe("swipe-up");
    expect(gestureKind(50, 5)).toBe("swipe");
  });
});
