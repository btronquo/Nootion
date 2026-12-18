import { describe, expect, it } from "vitest";
import { isTap, LONG_PRESS_MS, TAP_SLOP_PX } from "../src/editor/tap";

const at = (x: number, y: number, time: number) => ({ x, y, time });

describe("a tap on a link on a touch screen", () => {
  it("is a short touch that stays in place", () => {
    expect(isTap(at(100, 200, 0), at(100, 200, 120))).toBe(true);
    expect(isTap(at(100, 200, 0), at(106, 205, 300))).toBe(true);
  });

  it("is not a long press, which edits the link", () => {
    expect(isTap(at(100, 200, 0), at(100, 200, LONG_PRESS_MS))).toBe(false);
    expect(isTap(at(100, 200, 0), at(100, 200, 900))).toBe(false);
  });

  it("is not a finger that scrolls or selects", () => {
    expect(isTap(at(100, 200, 0), at(100, 200 + TAP_SLOP_PX + 1, 100))).toBe(false);
    expect(isTap(at(100, 200, 0), at(160, 200, 100))).toBe(false);
  });
});
