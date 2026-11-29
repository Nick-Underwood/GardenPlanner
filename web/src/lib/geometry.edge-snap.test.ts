// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { snapPoint } from './geometry.js';
import type { SnapTarget } from './geometry.js';

/**
 * Behavioral tests proving Draw.io/Figma-style snapping actually works against
 * real existing geometry — not just grid. Closest candidate wins; at an
 * endpoint the edge projection clamps to that endpoint so vertex and edge agree.
 */
describe('snapPoint against real entity geometry (behavioral)', () => {
  const snap = {
    enabled: true,
    grid: true,
    vertex: true,
    edge: true,
    center: false,
    intersection: false,
    tolerancePx: 8,
  };

  // A diagonal wall segment at 45°: (0,0) -> (100,100).
  const targets: SnapTarget[] = [
    { kind: 'vertex', point: { x: 0, y: 0 } },
    { kind: 'vertex', point: { x: 100, y: 100 } },
    { kind: 'edge', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } },
  ];

  it('snaps to the nearest point ON an edge segment (not just endpoints)', () => {
    // Point near the middle of the diagonal, off the line — projects to (50,50).
    const r = snapPoint({ x: 53, y: 47 }, snap, { cellSize: 40, targets, zoom: 1 });
    expect(r.snapped).toBe(true);
    expect(r.kind).toBe('edge');
    expect(Math.abs(r.x - 50)).toBeLessThan(0.5);
    expect(Math.abs(r.y - 50)).toBeLessThan(0.5);
  });

  it('snaps to the endpoint vertex when the cursor is past the segment end', () => {
    // Segment (10,10)->(100,100). Cursor (5,5) is before the start: the edge
    // projection clamps to (10,10), but the endpoint vertex is the true closest.
    const t2: SnapTarget[] = [
      { kind: 'vertex', point: { x: 10, y: 10 } },
      { kind: 'vertex', point: { x: 100, y: 100 } },
      { kind: 'edge', a: { x: 10, y: 10 }, b: { x: 100, y: 100 } },
    ];
    const r = snapPoint({ x: 5, y: 5 }, snap, { cellSize: 40, targets: t2, zoom: 1 });
    expect(r.snapped).toBe(true);
    expect(r.x).toBeCloseTo(10, 5);
    expect(r.y).toBeCloseTo(10, 5);
  });

  it('does NOT snap when the cursor is outside all tolerances', () => {
    // (183, 217) is ~17px from the nearest grid line and far from the diagonal.
    const r = snapPoint({ x: 183, y: 217 }, snap, { cellSize: 40, targets, zoom: 1 });
    expect(r.snapped).toBe(false);
    expect(r.x).toBe(183);
    expect(r.y).toBe(217);
  });

  it('tolerance scales with zoom (8px screen -> 8/zoom world units)', () => {
    // At zoom 2, a world offset of 6 -> 12 screen px, outside an 8px tolerance.
    const r = snapPoint({ x: 6, y: 0 }, snap, { cellSize: 40, targets: [{ kind: 'vertex', point: { x: 0, y: 0 } }], zoom: 2 });
    expect(r.snapped).toBe(false);
    // At zoom 0.5, same 6 -> 3 screen px, inside tolerance.
    const r2 = snapPoint({ x: 6, y: 0 }, snap, { cellSize: 40, targets: [{ kind: 'vertex', point: { x: 0, y: 0 } }], zoom: 0.5 });
    expect(r2.snapped).toBe(true);
  });

  it('grid snapping still works when no entity targets exist', () => {
    const r = snapPoint({ x: 43, y: 2 }, snap, { cellSize: 40, targets: [], zoom: 1 });
    expect(r.snapped).toBe(true);
    expect(r.kind).toBe('grid');
    expect(r.x).toBe(40);
    expect(r.y).toBe(0);
  });

  it('snapping disabled returns the raw point', () => {
    const r = snapPoint({ x: 53, y: 47 }, { ...snap, enabled: false }, { cellSize: 40, targets, zoom: 1 });
    expect(r.snapped).toBe(false);
    expect(r.x).toBe(53);
    expect(r.y).toBe(47);
  });

  it('edge targets only (no vertices): snaps to the segment, not a phantom endpoint', () => {
    const r = snapPoint({ x: 53, y: 47 }, snap, {
      cellSize: 40,
      targets: [{ kind: 'edge', a: { x: 0, y: 0 }, b: { x: 100, y: 100 } }],
      zoom: 1,
    });
    expect(r.kind).toBe('edge');
    expect(Math.abs(r.x - 50)).toBeLessThan(0.5);
  });
});
