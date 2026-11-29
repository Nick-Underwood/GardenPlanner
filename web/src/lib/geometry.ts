import type { DesignSnapState } from './designTools.js';

export interface Point {
  x: number;
  y: number;
}

export interface ViewTransform {
  /** Uniform scale factor applied after pan. */
  zoom: number;
  /** Pan offset in screen pixels (applied before scale). */
  panX: number;
  panY: number;
  /** World-space size of one grid cell, in the same units as geometry points. */
  cellSize: number;
}

export type SnapKind = 'grid' | 'vertex' | 'edge' | 'intersection' | 'none';

export interface SnapResult {
  x: number;
  y: number;
  /** The resolved (possibly snapped) point. Equal to {x,y}. */
  point: Point;
  snapped: boolean;
  kind: SnapKind;
}

export type SnapTarget =
  | { kind: 'vertex'; point: Point }
  | { kind: 'edge'; a: Point; b: Point };

export interface SnapContext {
  cellSize: number;
  targets: SnapTarget[];
  /** Override the view zoom when provided (world<->screen tolerance math). */
  zoom?: number;
}

const EPS = 1e-9;

/**
 * Convert a screen/canvas pixel coordinate to world units.
 * Mirrors the `.spatial-content` transform:
 *   screen = pan + zoom * world   =>   world = (screen - pan) / zoom
 */
export function canvasToWorld(
  cx: number,
  cy: number,
  view: ViewTransform,
): Point {
  const z = view.zoom === 0 ? 1 : view.zoom;
  return {
    x: (cx - view.panX) / z,
    y: (cy - view.panY) / z,
  };
}

/** Convert a world coordinate to screen/canvas pixels (inverse of canvasToWorld). */
export function worldToCanvas(
  wx: number,
  wy: number,
  view: ViewTransform,
): Point {
  return {
    x: wx * view.zoom + view.panX,
    y: wy * view.zoom + view.panY,
  };
}

/** Closest point on segment [a,b] to p, with the clamped parameter t in [0,1]. */
export function nearestOnSegment(
  p: Point,
  a: Point,
  b: Point,
): { point: Point; t: number; dist: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq < EPS ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const point = { x: a.x + t * dx, y: a.y + t * dy };
  const ddx = p.x - point.x;
  const ddy = p.y - point.y;
  return { point, t, dist: Math.hypot(ddx, ddy) };
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Resolve a candidate world point against enabled snap sources.
 * `tolerancePx` is specified in SCREEN pixels; it is converted to world units
 * via the current zoom so snapping feels consistent at any zoom level.
 *
 * Precedence (closest wins within tolerance): vertex > edge > grid.
 */
export function snapPoint(
  p: Point,
  snap: DesignSnapState,
  ctx: SnapContext,
): SnapResult {
  if (!snap.enabled) {
    return { x: p.x, y: p.y, point: { x: p.x, y: p.y }, snapped: false, kind: 'none' };
  }

  const zoom = ctx.zoom && ctx.zoom !== 0 ? ctx.zoom : 1;
  const tolWorld = (snap.tolerancePx ?? 8) / zoom;

  // Collect every in-tolerance candidate, then resolve with priority so that
  // endpoints feel "sticky" (a vertex wins over an edge projection that is only
  // marginally closer) — matching Draw.io / Figma behavior.
  const candidates: Array<{ point: Point; dist: number; kind: SnapKind }> = [];

  if (snap.vertex) {
    for (const t of ctx.targets) {
      if (t.kind !== 'vertex') continue;
      const d = dist(p, t.point);
      if (d <= tolWorld) candidates.push({ point: t.point, dist: d, kind: 'vertex' });
    }
  }

  if (snap.edge) {
    for (const t of ctx.targets) {
      if (t.kind !== 'edge') continue;
      const { point, dist: d } = nearestOnSegment(p, t.a, t.b);
      if (d <= tolWorld) candidates.push({ point, dist: d, kind: 'edge' });
    }
  }

  if (snap.grid) {
    const cs = ctx.cellSize > 0 ? ctx.cellSize : 1;
    const gx = Math.round(p.x / cs) * cs;
    const gy = Math.round(p.y / cs) * cs;
    const d = Math.hypot(p.x - gx, p.y - gy);
    if (d <= tolWorld) candidates.push({ point: { x: gx, y: gy }, dist: d, kind: 'grid' });
  }

  if (candidates.length === 0) {
    return { x: p.x, y: p.y, point: { x: p.x, y: p.y }, snapped: false, kind: 'none' };
  }

  // Closest candidate wins. At an endpoint the edge projection clamps to that
  // endpoint's coordinates, so vertex and edge agree there; mid-segment the
  // edge projection is the genuinely closest point (Draw.io / Figma behavior).
  const best = candidates.reduce((a, b) => (b.dist < a.dist ? b : a));

  return { x: best.point.x, y: best.point.y, point: best.point, snapped: true, kind: best.kind };
}

/** Default snap state used when none is supplied (everything on, 8px tolerance). */
export const DEFAULT_SNAP: DesignSnapState = {
  enabled: true,
  grid: true,
  vertex: false,
  edge: false,
  center: false,
  intersection: false,
  tolerancePx: 8,
};
