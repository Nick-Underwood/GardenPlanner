import type { Point } from './geometry.js';
import type { DesignEntity } from './types.js';

/**
 * MAP-302 — Dimensions & measurement overlay: pure measurement core.
 *
 * World units are canvas pixels; a grid cell is `cellSizePx` world units and
 * represents 12 inches (1 ft) of real garden, matching Grid.svelte's
 * "default 12in/cell" convention. All conversions flow through that ratio.
 */

export const INCHES_PER_CELL = 12;

export interface EntityMeasurement {
  /** Open path length (polyline/curve/line), world units. */
  lengthWorld?: number;
  /** Closed outline length (polygon/rect/circle), world units. */
  perimeterWorld?: number;
  /** Enclosed area (polygon/rect/circle), world units squared. */
  areaWorld?: number;
}

/** Sum of segment lengths along `points`; adds the closing segment when `closed`. */
export function pathLength(points: Point[], closed = false): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  if (closed) {
    const first = points[0];
    const last = points[points.length - 1];
    total += Math.hypot(first.x - last.x, first.y - last.y);
  }
  return total;
}

/** Shoelace area of a simple polygon (absolute value; vertex order agnostic). */
export function polygonArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Convert a world-unit length to inches given the grid cell size. */
export function worldToInches(worldLen: number, cellSizePx: number): number {
  const cs = cellSizePx > 0 ? cellSizePx : 1;
  return (worldLen / cs) * INCHES_PER_CELL;
}

/** Convert a world-unit area to square feet given the grid cell size. */
export function worldToSquareFeet(worldArea: number, cellSizePx: number): number {
  const cs = cellSizePx > 0 ? cellSizePx : 1;
  const inchesSq = (worldArea / (cs * cs)) * INCHES_PER_CELL * INCHES_PER_CELL;
  return inchesSq / 144;
}

/**
 * Format a world-unit length as feet+inches, e.g. `5' 6"`, `11"`, `12'`.
 * Inches are rounded to the nearest whole inch; 12" carries into feet.
 */
export function formatLength(worldLen: number, cellSizePx: number): string {
  const totalInches = Math.round(worldToInches(worldLen, cellSizePx));
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  if (feet === 0) return `${inches}"`;
  if (inches === 0) return `${feet}'`;
  return `${feet}' ${inches}"`;
}

/** Format a world-unit area as square feet with one decimal, e.g. `12.5 sq ft`. */
export function formatArea(worldArea: number, cellSizePx: number): string {
  const sqFt = worldToSquareFeet(worldArea, cellSizePx);
  const rounded = Math.round(sqFt * 10) / 10;
  return `${rounded} sq ft`;
}

/**
 * Measure a design entity's dimensions in world units.
 * Returns only the metrics that make sense for the entity's type:
 *  - polyline / curve / line → lengthWorld
 *  - polygon → perimeterWorld + areaWorld
 *  - rect → perimeterWorld + areaWorld (width/height geometry)
 *  - circle → perimeterWorld (circumference) + areaWorld
 * Text and unknown types yield an empty measurement.
 */
export function measureEntity(
  entity: Pick<DesignEntity, 'entityType' | 'geometry'>,
): EntityMeasurement {
  const geo = entity.geometry ?? {};
  const points = Array.isArray(geo.points) ? (geo.points as Point[]) : [];

  switch (entity.entityType) {
    case 'polyline':
    case 'curve':
    case 'line':
      return { lengthWorld: pathLength(points, false) };
    case 'polygon':
      return {
        perimeterWorld: pathLength(points, true),
        areaWorld: polygonArea(points),
      };
    case 'rect': {
      const w = typeof geo.width === 'number' ? Math.abs(geo.width) : 0;
      const h = typeof geo.height === 'number' ? Math.abs(geo.height) : 0;
      return { perimeterWorld: 2 * (w + h), areaWorld: w * h };
    }
    case 'circle': {
      const r = typeof geo.radius === 'number' ? Math.abs(geo.radius) : 0;
      return { perimeterWorld: 2 * Math.PI * r, areaWorld: Math.PI * r * r };
    }
    default:
      return {};
  }
}

/**
 * Live measurement for an in-progress draft: total placed length plus the
 * rubber-band segment to the hover point (when present).
 */
export function measureDraft(points: Point[], hover: Point | null): number {
  const placed = pathLength(points, false);
  if (!hover || points.length === 0) return placed;
  const last = points[points.length - 1];
  return placed + Math.hypot(hover.x - last.x, hover.y - last.y);
}
