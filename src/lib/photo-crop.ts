// The math behind placing a photo in the square frame of a profile picture. The photo always covers the frame:
// at zoom 1 its short side fits the frame exactly, and it can't be dragged far enough to show an empty edge.
// Offsets are in the same unit as `side`; the cropper passes side = 1, so they don't depend on its size on screen.

export const MAX_PHOTO_ZOOM = 4;

/** How many frame pixels one photo pixel takes. */
export function photoScale(width: number, height: number, side: number, zoom: number): number {
  return (side / Math.min(width, height)) * zoom;
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_PHOTO_ZOOM, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
}

/**
 * The photo's offset (its middle from the frame's middle, in frame pixels) kept within reach, so the photo never
 * leaves a gap in the frame.
 */
export function clampOffset(width: number, height: number, side: number, zoom: number, x: number, y: number): { x: number; y: number } {
  const scale = photoScale(width, height, side, zoom);
  const maxX = Math.max(0, (width * scale - side) / 2);
  const maxY = Math.max(0, (height * scale - side) / 2);
  const clamp = (value: number, max: number) => Math.min(max, Math.max(-max, value));
  return { x: clamp(x, maxX), y: clamp(y, maxY) };
}

/** The square of the photo, in its own pixels, that shows in the frame. */
export function visibleSquare(width: number, height: number, side: number, zoom: number, x: number, y: number): { sx: number; sy: number; size: number } {
  const scale = photoScale(width, height, side, zoom);
  return { sx: width / 2 - (side / 2 + x) / scale, sy: height / 2 - (side / 2 + y) / scale, size: side / scale };
}

/** The offset after zooming from `from` to `to` around the frame's middle, so the spot in the middle stays put. */
export function zoomOffset(from: number, to: number, x: number, y: number): { x: number; y: number } {
  return { x: (x * to) / from, y: (y * to) / from };
}
