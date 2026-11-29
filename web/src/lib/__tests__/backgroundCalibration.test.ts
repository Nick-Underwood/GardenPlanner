import { describe, expect, it } from 'vitest';
import {
  computeBackgroundScale,
  distancePx,
  footprintRectPoints,
  headingAngleDeg,
  headingRotationCorrection,
  unitToMeters,
} from '../backgroundCalibration.js';

describe('unitToMeters', () => {
  it('converts feet to meters', () => {
    expect(unitToMeters(1, 'ft')).toBeCloseTo(0.3048, 6);
    expect(unitToMeters(20, 'ft')).toBeCloseTo(6.096, 6);
  });

  it('passes meters through unchanged', () => {
    expect(unitToMeters(5, 'm')).toBe(5);
    expect(unitToMeters(0.25, 'm')).toBe(0.25);
  });
});

describe('distancePx', () => {
  it('computes euclidean distance', () => {
    expect(distancePx({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it('is zero for identical points', () => {
    expect(distancePx({ x: 7, y: 7 }, { x: 7, y: 7 })).toBe(0);
  });
});

describe('computeBackgroundScale', () => {
  const base = {
    knownDistance: 20,
    unit: 'ft' as const,
    measuredPixels: 200,
    metersPerCell: 0.3048, // 1 ft per cell
    cellSizePx: 40,
  };

  it('computes scale so measured pixels span the known distance', () => {
    // 20 ft = 6.096 m => 20 cells => 800 world px target; 800 / 200 = 4.
    expect(computeBackgroundScale(base)).toBeCloseTo(4, 9);
  });

  it('handles metric input', () => {
    // 10 m at 1 m/cell, 40 px cells => 400 px target; / 100 measured = 4.
    expect(
      computeBackgroundScale({
        knownDistance: 10,
        unit: 'm',
        measuredPixels: 100,
        metersPerCell: 1,
        cellSizePx: 40,
      })
    ).toBeCloseTo(4, 9);
  });

  it('scale of exactly 1 when background already matches world scale', () => {
    // 1 m reference at 1 m/cell (40 px) measured as 40 px on the image.
    expect(
      computeBackgroundScale({
        knownDistance: 1,
        unit: 'm',
        measuredPixels: 40,
        metersPerCell: 1,
        cellSizePx: 40,
      })
    ).toBeCloseTo(1, 9);
  });

  it.each([
    ['knownDistance zero', { ...base, knownDistance: 0 }],
    ['knownDistance negative', { ...base, knownDistance: -3 }],
    ['knownDistance NaN', { ...base, knownDistance: NaN }],
    ['measuredPixels zero', { ...base, measuredPixels: 0 }],
    ['measuredPixels NaN', { ...base, measuredPixels: NaN }],
    ['metersPerCell zero', { ...base, metersPerCell: 0 }],
    ['metersPerCell Infinity', { ...base, metersPerCell: Infinity }],
    ['cellSizePx zero', { ...base, cellSizePx: 0 }],
  ])('returns null for invalid input: %s', (_label, input) => {
    expect(computeBackgroundScale(input)).toBeNull();
  });
});

describe('headingAngleDeg', () => {
  it('is 0 for a rightward horizontal segment', () => {
    expect(headingAngleDeg({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(0, 9);
  });

  it('is 90 for a downward vertical segment (screen coords)', () => {
    expect(headingAngleDeg({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90, 9);
  });

  it('is 45 for an equal-run diagonal', () => {
    expect(headingAngleDeg({ x: 0, y: 0 }, { x: 5, y: 5 })).toBeCloseTo(45, 9);
  });

  it('is 180 for a leftward segment', () => {
    expect(Math.abs(headingAngleDeg({ x: 10, y: 0 }, { x: 0, y: 0 })!)).toBeCloseTo(180, 9);
  });

  it('returns null for degenerate (near-zero length) segments', () => {
    expect(headingAngleDeg({ x: 3, y: 3 }, { x: 3, y: 3 })).toBeNull();
    expect(headingAngleDeg({ x: 0, y: 0 }, { x: 1e-9, y: 0 })).toBeNull();
  });
});

describe('headingRotationCorrection', () => {
  it('rotates a tilted segment back to horizontal', () => {
    expect(headingRotationCorrection(30, 'horizontal')).toBe(-30);
    expect(headingRotationCorrection(-15, 'horizontal')).toBe(15);
  });

  it('rotates toward vertical (90 deg)', () => {
    expect(headingRotationCorrection(30, 'vertical')).toBe(60);
    expect(headingRotationCorrection(120, 'vertical')).toBe(-30);
  });

  it('is zero when already at target', () => {
    expect(headingRotationCorrection(0, 'horizontal')).toBe(0);
    expect(headingRotationCorrection(90, 'vertical')).toBe(0);
  });
});

describe('footprintRectPoints', () => {
  const garden = {
    metersPerCell: 0.3048, // 1 ft per cell
    cellSizePx: 40,
    gridCols: 16,
    gridRows: 12,
  };

  it('produces a centered axis-aligned rectangle in world px', () => {
    // 20 ft x 10 ft at 1 ft/cell (40 px) => 800 x 400 px, canvas 640 x 480.
    const pts = footprintRectPoints({ width: 20, height: 10, unit: 'ft', ...garden })!;
    expect(pts).toHaveLength(4);
    const centerX = (16 * 40) / 2; // 320
    const centerY = (12 * 40) / 2; // 240
    expect(pts[0]).toEqual({ x: centerX - 400, y: centerY - 200 });
    expect(pts[1]).toEqual({ x: centerX + 400, y: centerY - 200 });
    expect(pts[2]).toEqual({ x: centerX + 400, y: centerY + 200 });
    expect(pts[3]).toEqual({ x: centerX - 400, y: centerY + 200 });
  });

  it('respects metric units', () => {
    const pts = footprintRectPoints({
      width: 2,
      height: 1,
      unit: 'm',
      metersPerCell: 1,
      cellSizePx: 40,
      gridCols: 10,
      gridRows: 10,
    })!;
    // 2 m => 2 cells => 80 px wide; 1 m => 40 px tall; center 200,200.
    expect(pts[0]).toEqual({ x: 160, y: 180 });
    expect(pts[2]).toEqual({ x: 240, y: 220 });
  });

  it.each([
    ['width zero', { width: 0, height: 10, unit: 'ft' as const, ...garden }],
    ['height negative', { width: 10, height: -1, unit: 'ft' as const, ...garden }],
    ['width NaN', { width: NaN, height: 10, unit: 'ft' as const, ...garden }],
    ['metersPerCell missing', { width: 10, height: 10, unit: 'ft' as const, ...garden, metersPerCell: 0 }],
    ['cellSizePx zero', { width: 10, height: 10, unit: 'ft' as const, ...garden, cellSizePx: 0 }],
    ['gridCols zero', { width: 10, height: 10, unit: 'ft' as const, ...garden, gridCols: 0 }],
  ])('returns null for invalid input: %s', (_label, input) => {
    expect(footprintRectPoints(input)).toBeNull();
  });
});
