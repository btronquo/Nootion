import { describe, expect, it } from "vitest";
import { DRAG_EDGE_ZONE, DRAG_MAX_SPEED, dragEdgeSpeed, wheelPixels } from "../src/editor/dragScroll";

describe("page scrolling while a block is dragged", () => {
  it("stays put away from the top and the bottom", () => {
    expect(dragEdgeSpeed(400, 0, 800)).toBe(0);
    expect(dragEdgeSpeed(DRAG_EDGE_ZONE, 0, 800)).toBe(0);
    expect(dragEdgeSpeed(800 - DRAG_EDGE_ZONE, 0, 800)).toBe(0);
  });

  it("scrolls up near the top or above it, down near the bottom", () => {
    expect(dragEdgeSpeed(60, 50, 800)).toBeLessThan(0);
    expect(dragEdgeSpeed(10, 50, 800)).toBeLessThan(0);
    expect(dragEdgeSpeed(790, 50, 800)).toBeGreaterThan(0);
  });

  it("goes faster nearer the edge, up to a limit", () => {
    expect(dragEdgeSpeed(5, 0, 800)).toBeLessThan(dragEdgeSpeed(60, 0, 800));
    expect(dragEdgeSpeed(795, 0, 800)).toBeGreaterThan(dragEdgeSpeed(740, 0, 800));
    expect(dragEdgeSpeed(-5000, 0, 800)).toBe(-DRAG_MAX_SPEED);
    expect(dragEdgeSpeed(5000, 0, 800)).toBe(DRAG_MAX_SPEED);
  });

  it("keeps a middle to drop in, in a short box", () => {
    expect(dragEdgeSpeed(100, 0, 200)).toBe(0);
    expect(dragEdgeSpeed(5, 0, 200)).toBeLessThan(0);
    expect(dragEdgeSpeed(5, 0, 0)).toBe(0);
  });

  it("reads the wheel in pixels, lines or pages", () => {
    expect(wheelPixels({ deltaY: 120, deltaMode: 0 }, 800)).toBe(120);
    expect(wheelPixels({ deltaY: 3, deltaMode: 1 }, 800)).toBe(48);
    expect(wheelPixels({ deltaY: -1, deltaMode: 2 }, 800)).toBe(-800);
  });
});
