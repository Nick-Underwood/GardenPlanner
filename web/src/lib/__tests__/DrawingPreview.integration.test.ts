// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { render } from '@testing-library/svelte';
import DrawingPreview from '../components/DrawingPreview.svelte';
import { mapViewStore } from '../stores/mapView.js';
import type { Garden } from '../types.js';

const garden = {
  id: 1,
  name: 'Test',
  gridCols: 10,
  gridRows: 10,
  cellSizePx: 40,
} as unknown as Garden;

function setDrawing(tool: string, points: { x: number; y: number }[], hover: { x: number; y: number } | null) {
  mapViewStore.set({
    mode: 'design-studio',
    drawingTool: tool,
    isDrawing: true,
    draftTool: tool,
    draftPoints: points,
    hoverPoint: hover,
    activeLayerId: 1,
    snapEnabled: true,
    snapToGrid: true,
    snapToVertex: true,
    snapToEdge: true,
    snapToCenter: true,
    snapToIntersection: false,
    layer: 'all',
    growthStage: 'mature',
    showGrid: true,
    selectedTool: null,
  } as any);
}

describe('DrawingPreview component (behavioral)', () => {
  beforeEach(() => {
    mapViewStore.set({ isDrawing: false, drawingTool: 'select', draftPoints: [], hoverPoint: null, snapEnabled: true } as any);
  });

  it('renders nothing when not drawing', () => {
    const { container } = render(DrawingPreview, { garden });
    expect(container.querySelector('svg.drawing-preview')).toBeNull();
  });

  it('renders a vertex marker + number for each placed point', () => {
    setDrawing('polygon', [{ x: 40, y: 40 }, { x: 200, y: 40 }], null);
    const { container } = render(DrawingPreview, { garden });
    const svg = container.querySelector('svg.drawing-preview');
    expect(svg).not.toBeNull();
    const circles = svg!.querySelectorAll('circle');
    // 2 placed-vertex markers (the snap ring only shows with a hover point)
    expect(circles.length).toBe(2);
    const texts = svg!.querySelectorAll('text');
    expect(texts.length).toBe(2);
    expect(texts[0].textContent).toBe('1');
    expect(texts[1].textContent).toBe('2');
  });

  it('renders a snap ring on the hover cursor when snapping is on', () => {
    setDrawing('polyline', [{ x: 40, y: 40 }], { x: 120, y: 80 });
    const { container } = render(DrawingPreview, { garden });
    const svg = container.querySelector('svg.drawing-preview');
    // placed vertex (1) + snap ring (1) + hover dot (1) = 3 circles
    expect(svg!.querySelectorAll('circle').length).toBe(3);
  });

  it('draws a dashed polyline for an open multi-point shape', () => {
    setDrawing('polyline', [{ x: 40, y: 40 }, { x: 120, y: 40 }, { x: 120, y: 120 }], { x: 200, y: 200 });
    const { container } = render(DrawingPreview, { garden });
    const poly = container.querySelector('polyline');
    expect(poly).not.toBeNull();
    expect(poly!.getAttribute('points')).toContain('40,40');
  });

  it('draws a circle preview for the circle tool', () => {
    setDrawing('circle', [{ x: 100, y: 100 }, { x: 200, y: 100 }], null);
    const { container } = render(DrawingPreview, { garden });
    const c = container.querySelector('circle[r="100"]');
    expect(c).not.toBeNull();
    expect(c!.getAttribute('cx')).toBe('100');
  });
});
