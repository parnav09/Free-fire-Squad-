export type StratMeetPointerPoint = { x: number; y: number };
export type StratMeetCameraOffset = { x: number; y: number };
export type StratMeetPinchBaseline = {
  distance: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  centerX: number;
  centerY: number;
  /** Untransformed map-stage center in client CSS pixels. */
  originX: number;
  originY: number;
};

/**
 * Build a fresh pinch baseline from the first two active pointers.
 * Re-basing after pointer membership changes prevents a stale distance/centroid
 * from producing a camera jump when a third finger enters or leaves.
 */
export function createStratMeetPinchBaseline(
  pointers: readonly StratMeetPointerPoint[],
  zoom: number,
  offset: StratMeetCameraOffset,
  mapOrigin: StratMeetPointerPoint = {x:0,y:0},
): StratMeetPinchBaseline | null {
  if (pointers.length < 2 || !Number.isFinite(zoom) || zoom <= 0) return null;
  const [first, second] = pointers;
  const dx = second.x - first.x;
  const dy = second.y - first.y;
  return {
    distance: Math.max(1, Math.hypot(dx, dy)),
    zoom,
    offsetX: offset.x,
    offsetY: offset.y,
    centerX: (first.x + second.x) / 2,
    centerY: (first.y + second.y) / 2,
    originX: mapOrigin.x,
    originY: mapOrigin.y,
  };
}
