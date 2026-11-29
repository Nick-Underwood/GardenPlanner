import { describe, expect, it } from 'vitest';
import { buildDesignEntityDraft, DESIGN_TOOL_OPTIONS } from '../designTools.js';

describe('design tool helpers', () => {
  it('exposes the drawing tools used by the map shortcuts', () => {
    expect(DESIGN_TOOL_OPTIONS.map((tool) => tool.id)).toEqual(['polygon', 'polyline', 'curve', 'circle']);
    expect(DESIGN_TOOL_OPTIONS.map((tool) => tool.shortcut)).toEqual(['1', '2', '3', '4']);
  });

  it('builds a polygon draft anchored to a grid cell', () => {
    const draft = buildDesignEntityDraft('polygon', { row: 2, col: 3 }, 40, {
      enabled: true,
      grid: true,
      edge: true,
      center: true,
      intersection: false,
    });

    expect(draft.entityType).toBe('polygon');
    expect(draft.geometry.points).toHaveLength(4);
    expect(draft.geometry.points?.[0]).toEqual({ x: 120, y: 80 });
    expect(draft.geometry.points?.[2]).toEqual({ x: 160, y: 120 });
  });

  it('builds a circle draft with a center point and radius', () => {
    const draft = buildDesignEntityDraft('circle', { row: 1, col: 1 }, 50, {
      enabled: true,
      grid: true,
      edge: true,
      center: true,
      intersection: false,
    });

    expect(draft.entityType).toBe('circle');
    expect(draft.geometry.x).toBe(75);
    expect(draft.geometry.y).toBe(75);
    expect(draft.geometry.radius).toBeGreaterThan(20);
  });
});