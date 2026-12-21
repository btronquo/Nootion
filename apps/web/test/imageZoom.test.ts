import { describe, expect, it } from "vitest";
import { NO_ZOOM, zoomAt, type Point, type Zoom } from "../src/editor/imageZoom";

const centre: Point = { x: 200, y: 400 };
/** Where a point of the image (from its centre, unzoomed) is on the screen with this zoom. */
const onScreen = (z: Zoom, p: Point): Point => ({ x: centre.x + z.x + z.scale * p.x, y: centre.y + z.y + z.scale * p.y });

describe("image viewer zoom", () => {
  it("keeps the tapped point under the finger", () => {
    const z = zoomAt(NO_ZOOM, 2.5, centre, { x: 300, y: 500 });
    expect(onScreen(z, { x: 100, y: 100 })).toEqual({ x: 300, y: 500 });
  });

  it("keeps the point pinched off-centre between the fingers through every move of the pinch (#120)", () => {
    const start: Zoom = NO_ZOOM;
    const mid: Point = { x: 350, y: 250 };
    const pinched: Point = { x: mid.x - centre.x, y: mid.y - centre.y };
    // Each move starts again from the zoom of the pinch's start, as the viewer does, with the fingers drifting.
    let z = start;
    for (let i = 1; i <= 20; i++) {
      const to = { x: mid.x + i * 3, y: mid.y - i * 2 };
      z = zoomAt(start, 1 + i * 0.25, centre, mid, to);
      const p = onScreen(z, pinched);
      expect(p.x).toBeCloseTo(to.x);
      expect(p.y).toBeCloseTo(to.y);
    }
  });

  it("carries on from an image already zoomed and moved", () => {
    const from: Zoom = { scale: 2, x: -120, y: 60 };
    const at: Point = { x: 120, y: 300 };
    const p: Point = { x: (at.x - centre.x - from.x) / from.scale, y: (at.y - centre.y - from.y) / from.scale };
    const z = zoomAt(from, 4, centre, at, { x: 140, y: 320 });
    expect(onScreen(z, p).x).toBeCloseTo(140);
    expect(onScreen(z, p).y).toBeCloseTo(320);
  });
});
