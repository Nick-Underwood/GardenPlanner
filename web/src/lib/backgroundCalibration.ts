/**
 * Pure math core for MAP-402 background import + calibration.
 *
 * Extracted from web/src/routes/+page.svelte so the scale / heading /
 * footprint computations are unit-testable in isolation. All functions are
 * side-effect free; UI validation toasts stay in the page component.
 *
 * Unit conventions (matching the design studio):
 * - World units are pixels; 1 grid cell = `cellSizePx` px.
 * - `metersPerCell` comes from the garden's geo alignment.
 */

export type LinearUnit = 'ft' | 'm';

export interface CalibrationPoint {
  x: number;
  y: number;
}

const FEET_TO_METERS = 0.3048;

/** Convert a scalar distance in the given unit to meters. */
export function unitToMeters(value: number, unit: LinearUnit): number {
  return unit === 'ft' ? value * FEET_TO_METERS : value;
}

/** Euclidean pixel distance between two calibration points. */
export function distancePx(a: CalibrationPoint, b: CalibrationPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export interface BackgroundScaleInput {
  /** Real-world reference distance the user measured (in `unit`). */
  knownDistance: number;
  unit: LinearUnit;
  /** Pixel length of that same reference on the imported background. */
  measuredPixels: number;
  /** Garden geo alignment: meters represented by one grid cell. */
  metersPerCell: number;
  /** Pixel size of one grid cell in world space. */
  cellSizePx: number;
}

/**
 * Compute the uniform background scale factor that makes `measuredPixels`
 * span exactly `knownDistance` in world space.
 * Returns null when any input is non-finite / non-positive or the resulting
 * scale is invalid.
 */
export function computeBackgroundScale(input: BackgroundScaleInput): number | null {
  const { knownDistance, unit, measuredPixels, metersPerCell, cellSizePx } = input;
  if (!Number.isFinite(knownDistance) || knownDistance <= 0) return null;
  if (!Number.isFinite(measuredPixels) || measuredPixels <= 0) return null;
  if (!Number.isFinite(metersPerCell) || metersPerCell <= 0) return null;
  if (!Number.isFinite(cellSizePx) || cellSizePx <= 0) return null;

  const meters = unitToMeters(knownDistance, unit);
  const cells = meters / metersPerCell;
  const targetPixels = cells * cellSizePx;
  const scale = targetPixels / measuredPixels;

  return Number.isFinite(scale) && scale > 0 ? scale : null;
}

/**
 * Angle (degrees, atan2 convention: 0 = +x axis, positive clockwise in
 * screen coords) of the A→B calibration segment.
 * Returns null for degenerate (near-zero length) segments.
 */
export function headingAngleDeg(a: CalibrationPoint, b: CalibrationPoint): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-6) return null;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export type HeadingTarget = 'horizontal' | 'vertical';

/**
 * Rotation delta (degrees) to apply to the background so a segment currently
 * at `angleDeg` ends up horizontal (0°) or vertical (90°).
 */
export function headingRotationCorrection(angleDeg: number, target: HeadingTarget): number {
  const targetDeg = target === 'horizontal' ? 0 : 90;
  return targetDeg - angleDeg;
}

export interface FootprintInput {
  /** Real-world drawing width/height (in `unit`). */
  width: number;
  height: number;
  unit: LinearUnit;
  metersPerCell: number;
  cellSizePx: number;
  gridCols: number;
  gridRows: number;
}

/**
 * Axis-aligned rectangle (4 points, clockwise from top-left) for a measured
 * drawing footprint, centered on the garden canvas, in world pixels.
 * Returns null when dimensions or garden geometry are invalid.
 */
export function footprintRectPoints(input: FootprintInput): CalibrationPoint[] | null {
  const { width, height, unit, metersPerCell, cellSizePx, gridCols, gridRows } = input;
  if (!Number.isFinite(width) || width <= 0) return null;
  if (!Number.isFinite(height) || height <= 0) return null;
  if (!Number.isFinite(metersPerCell) || metersPerCell <= 0) return null;
  if (!Number.isFinite(cellSizePx) || cellSizePx <= 0) return null;
  if (!Number.isFinite(gridCols) || gridCols <= 0) return null;
  if (!Number.isFinite(gridRows) || gridRows <= 0) return null;

  const widthPx = (unitToMeters(width, unit) / metersPerCell) * cellSizePx;
  const heightPx = (unitToMeters(height, unit) / metersPerCell) * cellSizePx;

  const centerX = (gridCols * cellSizePx) / 2;
  const centerY = (gridRows * cellSizePx) / 2;
  const halfW = widthPx / 2;
  const halfH = heightPx / 2;

  return [
    { x: centerX - halfW, y: centerY - halfH },
    { x: centerX + halfW, y: centerY - halfH },
    { x: centerX + halfW, y: centerY + halfH },
    { x: centerX - halfW, y: centerY + halfH },
  ];
}
