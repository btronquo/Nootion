import { describe, expect, it } from "vitest";
import { EDGE_ZONE, MAX_SPEED, edgeSpeed } from "../src/editor/codeScroll";

describe("code block scrolling while selecting", () => {
  it("stays put away from the edges", () => {
    expect(edgeSpeed(300, 100, 600)).toBe(0);
    expect(edgeSpeed(100 + EDGE_ZONE, 100, 600)).toBe(0);
    expect(edgeSpeed(600 - EDGE_ZONE, 100, 600)).toBe(0);
  });

  it("scrolls left near or past the left edge, right near or past the right edge", () => {
    expect(edgeSpeed(105, 100, 600)).toBeLessThan(0);
    expect(edgeSpeed(20, 100, 600)).toBeLessThan(0);
    expect(edgeSpeed(595, 100, 600)).toBeGreaterThan(0);
    expect(edgeSpeed(900, 100, 600)).toBeGreaterThan(0);
  });

  it("goes faster the further past, up to a limit", () => {
    expect(edgeSpeed(650, 100, 600)).toBeGreaterThan(edgeSpeed(600, 100, 600));
    expect(edgeSpeed(5000, 100, 600)).toBe(MAX_SPEED);
    expect(edgeSpeed(-5000, 100, 600)).toBe(-MAX_SPEED);
  });

  it("doesn't scroll a block too narrow to have a middle", () => {
    expect(edgeSpeed(110, 100, 140)).toBe(0);
  });
});
