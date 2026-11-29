import { describe, it, expect } from 'vitest';
import {
  INCHES_PER_CELL,
  pathLength,
  polygonArea,
  worldToInches,
  worldToSquareFeet,
  formatLength,
  formatArea,
  measureEntity,
  measureDraft,
} from '../measure.js';

const CELL = 40; // world units per cell (= 12 inches)

describe('pathLength', () => {
  it('returns 0 for fewer than 2 points', () => {
    expect(pathLength([])).toBe(0);
    expect(pathLength([{ x: 1, y: 1 }])).toBe(0);
  });

  it('sums open path segments', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
    ];
    expect(pathLength(pts, false)).toBeCloseTo(7);
  });

  it('adds the closing segment when closed', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
    ];
    // closing hypotenuse 5 → 3-4-5 triangle perimeter
    expect(pathLength(pts, true)).toBeCloseTo(12);
  });
});

describe('polygonArea', () => {
  it('returns 0 for degenerate polygons', () => {
    expect(polygonArea([])).toBe(0);
    expect(polygonArea([{ x: 0, y: 0 }, { x: 1, y: 0 }])).toBe(0);
  });

  it('computes a unit square regardless of winding', () => {
    const ccw = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const cw = [...ccw].reverse();
    expect(polygonArea(ccw)).toBeCloseTo(1);
    expect(polygonArea(cw)).toBeCloseTo(1);
  });

  it('computes a right triangle', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 0, y: 3 },
    ];
    expect(polygonArea(tri)).toBeCloseTo(6);
  });
});

describe('unit conversion', () => {
  it('one cell equals 12 inches', () => {
    expect(worldToInches(CELL, CELL)).toBeCloseTo(INCHES_PER_CELL);
  });

  it('one square cell equals one square foot', () => {
    expect(worldToSquareFeet(CELL * CELL, CELL)).toBeCloseTo(1);
  });

  it('guards against zero cell size', () => {
    expect(worldToInches(10, 0)).toBeCloseTo(120);
    expect(worldToSquareFeet(10, 0)).toBeCloseTo(10);
  });
});

describe('formatting', () => {
  it('formats inches-only under a foot', () => {
    expect(formatLength(CELL * (11 / 12), CELL)).toBe('11"');
  });

  it('formats whole feet without inches', () => {
    expect(formatLength(CELL * 3, CELL)).toBe("3'");
  });

  it('formats mixed feet and inches', () => {
    expect(formatLength(CELL * 5.5, CELL)).toBe('5\' 6"');
  });

  it('carries 12 inches into feet on rounding', () => {
    // 1.999 ft rounds to 24 inches → 2'
    expect(formatLength(CELL * 1.999, CELL)).toBe("2'");
  });

  it('formats area with one decimal', () => {
    expect(formatArea(CELL * CELL * 12.55, CELL)).toBe('12.6 sq ft');
    expect(formatArea(CELL * CELL * 12.54, CELL)).toBe('12.5 sq ft');
    expect(formatArea(CELL * CELL, CELL)).toBe('1 sq ft');
  });
});

describe('measureEntity', () => {
  it('measures polylines as open length', () => {
    const m = measureEntity({
      entityType: 'polyline',
      geometry: { points: [{ x: 0, y: 0 }, { x: 3, y: 4 }] },
    });
    expect(m.lengthWorld).toBeCloseTo(5);
    expect(m.areaWorld).toBeUndefined();
  });

  it('measures polygons with perimeter and area', () => {
    const m = measureEntity({
      entityType: 'polygon',
      geometry: {
        points: [
          { x: 0, y: 0 },
          { x: CELL, y: 0 },
          { x: CELL, y: CELL },
          { x: 0, y: CELL },
        ],
      },
    });
    expect(m.perimeterWorld).toBeCloseTo(4 * CELL);
    expect(m.areaWorld).toBeCloseTo(CELL * CELL);
  });

  it('measures rects from width/height', () => {
    const m = measureEntity({ entityType: 'rect', geometry: { width: 4, height: 3 } });
    expect(m.perimeterWorld).toBeCloseTo(14);
    expect(m.areaWorld).toBeCloseTo(12);
  });

  it('measures circles from radius', () => {
    const m = measureEntity({ entityType: 'circle', geometry: { radius: 2 } });
    expect(m.perimeterWorld).toBeCloseTo(4 * Math.PI);
    expect(m.areaWorld).toBeCloseTo(4 * Math.PI);
  });

  it('returns empty for text entities', () => {
    expect(measureEntity({ entityType: 'text', geometry: { text: 'hi' } })).toEqual({});
  });

  it('tolerates missing geometry points', () => {
    expect(measureEntity({ entityType: 'polygon', geometry: {} })).toEqual({
      perimeterWorld: 0,
      areaWorld: 0,
    });
  });
});

describe('measureDraft', () => {
  it('returns placed length when no hover point', () => {
    expect(measureDraft([{ x: 0, y: 0 }, { x: 3, y: 0 }], null)).toBeCloseTo(3);
  });

  it('adds the rubber-band segment to the hover point', () => {
    expect(measureDraft([{ x: 0, y: 0 }, { x: 3, y: 0 }], { x: 3, y: 4 })).toBeCloseTo(7);
  });

  it('returns 0 for an empty draft even with hover', () => {
    expect(measureDraft([], { x: 5, y: 5 })).toBe(0);
  });
});
