import { describe, it, expect } from 'vitest';
import {
  type ViewTransform,
  type Point,
  type SnapTarget,
  canvasToWorld,
  worldToCanvas,
  nearestOnSegment,
  snapPoint,
} from './geometry.js';

const unitView: ViewTransform = {
  zoom: 1,
  panX: 0,
  panY: 0,
  cellSize: 40,
};

describe('canvasToWorld / worldToCanvas', () => {
  it('is identity at zoom=1, pan=0', () => {
    const w = canvasToWorld(120, 80, unitView);
    expect(w).toEqual({ x: 120, y: 80 });
    const c = worldToCanvas(120, 80, unitView);
    expect(c).toEqual({ x: 120, y: 80 });
  });

  it('round-trips a world point through canvas transform', () => {
    const view: ViewTransform = { zoom: 2, panX: 30, panY: -10, cellSize: 40 };
    const world: Point = { x: 55, y: 90 };
    const canvas = worldToCanvas(world.x, world.y, view);
    expect(canvas).toEqual({ x: 55 * 2 + 30, y: 90 * 2 - 10 });
    const back = canvasToWorld(canvas.x, canvas.y, view);
    expect(back.x).toBeCloseTo(55, 6);
    expect(back.y).toBeCloseTo(90, 6);
  });

  it('inverts pan-then-scale as expected by the .spatial-content transform', () => {
    const view: ViewTransform = { zoom: 1.5, panX: 12, panY: 12, cellSize: 40 };
    const canvas: Point = { x: 100, y: 100 };
    const world = canvasToWorld(canvas.x, canvas.y, view);
    expect(world.x).toBeCloseTo((100 - 12) / 1.5, 9);
    expect(world.y).toBeCloseTo((100 - 12) / 1.5, 9);
  });
});

describe('nearestOnSegment', () => {
  it('returns endpoint when projection is before the segment', () => {
    const seg: [Point, Point] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const r = nearestOnSegment({ x: -5, y: 3 }, seg[0], seg[1]);
    expect(r.point).toEqual({ x: 0, y: 0 });
    expect(r.t).toBe(0);
  });

  it('returns the closest interior point on the segment', () => {
    const seg: [Point, Point] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const r = nearestOnSegment({ x: 5, y: 4 }, seg[0], seg[1]);
    expect(r.point.x).toBeCloseTo(5, 6);
    expect(r.point.y).toBeCloseTo(0, 6);
    expect(r.t).toBeCloseTo(0.5, 6);
  });

  it('returns endpoint when projection is past the segment', () => {
    const seg: [Point, Point] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    const r = nearestOnSegment({ x: 20, y: 0 }, seg[0], seg[1]);
    expect(r.point).toEqual({ x: 10, y: 0 });
    expect(r.t).toBe(1);
  });
});

describe('snapPoint', () => {
  const gridView: ViewTransform = { ...unitView };

  it('passes through when snapping disabled', () => {
    const r = snapPoint({ x: 23, y: 37 }, {
      enabled: false,
      grid: true,
      vertex: true,
      edge: true,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: gridView.cellSize, targets: [] });
    expect(r.x).toBe(23);
    expect(r.y).toBe(37);
    expect(r.snapped).toBe(false);
  });

  it('snaps to nearest grid intersection', () => {
    const r = snapPoint({ x: 42, y: 3 }, {
      enabled: true,
      grid: true,
      vertex: false,
      edge: false,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: gridView.cellSize, targets: [] });
    expect(r.x).toBe(40);
    expect(r.y).toBe(0);
    expect(r.snapped).toBe(true);
    expect(r.kind).toBe('grid');
  });

  it('snaps to a nearby entity vertex within tolerance', () => {
    const targets: SnapTarget[] = [
      { kind: 'vertex', point: { x: 100, y: 100 } },
    ];
    const r = snapPoint({ x: 103, y: 98 }, {
      enabled: true,
      grid: false,
      vertex: true,
      edge: false,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: gridView.cellSize, targets });
    expect(r.point).toEqual({ x: 100, y: 100 });
    expect(r.x).toBe(100);
    expect(r.y).toBe(100);
    expect(r.kind).toBe('vertex');
  });

  it('snaps to nearest point on an entity edge within tolerance', () => {
    const targets: SnapTarget[] = [
      { kind: 'edge', a: { x: 0, y: 100 }, b: { x: 200, y: 100 } },
    ];
    const r = snapPoint({ x: 120, y: 96 }, {
      enabled: true,
      grid: false,
      vertex: false,
      edge: true,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: gridView.cellSize, targets });
    expect(r.point).toEqual({ x: 120, y: 100 });
    expect(r.kind).toBe('edge');
  });

  it('ignores targets beyond tolerance and falls back to passthrough', () => {
    const targets: SnapTarget[] = [
      { kind: 'vertex', point: { x: 500, y: 500 } },
    ];
    const r = snapPoint({ x: 23, y: 37 }, {
      enabled: true,
      grid: false,
      vertex: true,
      edge: false,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: gridView.cellSize, targets });
    expect(r.snapped).toBe(false);
    expect(r.x).toBe(23);
    expect(r.y).toBe(37);
  });

  it('respects zoom: tolerance is in screen px, compared in world units', () => {
    const zoomedView: ViewTransform = { zoom: 2, panX: 0, panY: 0, cellSize: 40 };
    const targets: SnapTarget[] = [
      { kind: 'vertex', point: { x: 100, y: 100 } },
    ];
    // 15 world units away; at zoom 2 that is 30 screen px -> outside 8px tolerance
    const r = snapPoint({ x: 115, y: 100 }, {
      enabled: true,
      grid: false,
      vertex: true,
      edge: false,
      tolerancePx: 8,
      center: false,
      intersection: false,
    }, { cellSize: zoomedView.cellSize, targets, zoom: zoomedView.zoom });
    expect(r.snapped).toBe(false);
  });
});
