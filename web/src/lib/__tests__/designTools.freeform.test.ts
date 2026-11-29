import { describe, it, expect } from 'vitest';
import { buildFreeformDraft } from '../designTools.js';
import type { DesignSnapState } from '../designTools.js';

const snap: DesignSnapState = {
  enabled: true,
  grid: true,
  edge: true,
  center: false,
  intersection: false,
  vertex: true,
  tolerancePx: 8,
};

describe('buildFreeformDraft', () => {
  it('builds a closed polygon from vertices', () => {
    const d = buildFreeformDraft('polygon', [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ], snap);
    expect(d.entityType).toBe('polygon');
    expect(d.geometry.points).toHaveLength(4);
    expect(d.properties.vertexCount).toBe(4);
    expect(d.style.fill).toBe('#8aa879');
  });

  it('builds an open polyline / curve', () => {
    const pl = buildFreeformDraft('polyline', [{ x: 1, y: 2 }, { x: 3, y: 4 }], snap);
    expect(pl.entityType).toBe('polyline');
    const cv = buildFreeformDraft('curve', [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }], snap);
    expect(cv.entityType).toBe('curve');
  });

  it('builds a circle from center + edge point', () => {
    const c = buildFreeformDraft('circle', [{ x: 50, y: 50 }, { x: 150, y: 50 }], snap);
    expect(c.entityType).toBe('circle');
    expect(c.geometry).toMatchObject({ x: 50, y: 50, radius: 100 });
  });

  it('throws if circle lacks 2 points', () => {
    expect(() => buildFreeformDraft('circle', [{ x: 0, y: 0 }], snap)).toThrow();
  });

  it('encodes the active snap modes into properties', () => {
    const d = buildFreeformDraft('polygon', [{ x: 0, y: 0 }, { x: 10, y: 0 }], snap);
    expect(String(d.properties.snapMode)).toContain('grid');
    expect(String(d.properties.snapMode)).toContain('edge');
  });
});
