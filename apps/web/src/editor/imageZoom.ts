/** How the full-screen image viewer's image is zoomed and moved by the fingers: a scale and a translation, in pixels. */
export type Zoom = { scale: number; x: number; y: number };
export type Point = { x: number; y: number };

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };

/**
 * Zooms the image to this scale, so that the point of the image that was on the screen at `at` (with the zoom `from`)
 * ends up at `to`: under the finger of a double tap, between the fingers of a pinch as they move.
 *
 * `centre` is where the image's centre is on the screen when it is neither moved nor zoomed. It must not be read from
 * the image's transformed box during a pinch: that box already carries the moves the pinch made so far, and feeding
 * them back in made the image slide away from the fingers faster and faster (#120).
 */
export function zoomAt(from: Zoom, scale: number, centre: Point, at: Point, to: Point = at): Zoom {
  // The point of the image (from its centre, unzoomed) under the finger.
  const lx = (at.x - centre.x - from.x) / from.scale;
  const ly = (at.y - centre.y - from.y) / from.scale;
  return { scale, x: to.x - centre.x - scale * lx, y: to.y - centre.y - scale * ly };
}
