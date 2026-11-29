// @vitest-environment happy-dom
// MAP-303 slice 3: unit tests for the command-palette map actions
// (buildMapCommandItems) — navigation targets, store mutations, hotkey docs.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { buildMapCommandItems } from '../paletteMapActions.js';
import { mapViewStore } from '../stores/mapView.js';
import { DESIGN_TOOL_OPTIONS } from '../designTools.js';

function resetMapView(overrides: Record<string, unknown> = {}) {
  mapViewStore.set({
    mode: 'quick-paint',
    drawingTool: 'select',
    isDrawing: false,
    draftTool: null,
    draftPoints: [],
    hoverPoint: null,
    activeLayerId: null,
    layerVisibility: {},
    snapEnabled: true,
    snapToGrid: true,
    snapToVertex: true,
    snapToEdge: true,
    snapToCenter: true,
    snapToIntersection: false,
    layer: 'terrain',
    growthStage: 'mature',
    selectedCellId: null,
    selectedDesignEntityId: null,
    showGrid: true,
    showPlants: true,
    showSun: false,
    showRotation: false,
    showOrganic: true,
    showSlope: true,
    showContours: false,
    showMeasurements: false,
    stylePack: null,
    viewportZoom: 1,
    viewportPanX: 0,
    viewportPanY: 0,
    spatialScaleMode: 'bed',
    ...overrides,
  } as any);
}

describe('buildMapCommandItems (MAP-303 palette map actions)', () => {
  let gotoSpy: ReturnType<typeof vi.fn<(href: string) => void>>;
  let items: ReturnType<typeof buildMapCommandItems>;

  beforeEach(() => {
    resetMapView();
    gotoSpy = vi.fn();
    items = buildMapCommandItems(gotoSpy);
  });

  const byId = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) throw new Error(`missing palette item ${id}`);
    return item;
  };

  it('exposes the full stable set of map action ids', () => {
    const ids = items.map((i) => i.id);
    expect(ids).toEqual([
      'map-design-studio',
      'map-quick-paint',
      ...DESIGN_TOOL_OPTIONS.map((t) => `map-tool-${t.id}`),
      'map-toggle-snap',
      'map-toggle-measure',
    ]);
  });

  it('design studio action navigates home and enters design-studio mode', () => {
    byId('map-design-studio').run();
    expect(gotoSpy).toHaveBeenCalledWith('/');
    expect(get(mapViewStore).mode).toBe('design-studio');
  });

  it('paint mode action navigates home, leaves design mode, and resets tool to select', () => {
    resetMapView({ mode: 'design-studio', drawingTool: 'polygon' });
    byId('map-quick-paint').run();
    expect(gotoSpy).toHaveBeenCalledWith('/');
    const s = get(mapViewStore);
    expect(s.mode).toBe('quick-paint');
    expect(s.drawingTool).toBe('select');
  });

  it('creates one tool action per DESIGN_TOOL_OPTIONS entry that arms that tool in design mode', () => {
    for (const tool of DESIGN_TOOL_OPTIONS) {
      resetMapView();
      byId(`map-tool-${tool.id}`).run();
      const s = get(mapViewStore);
      expect(s.mode).toBe('design-studio');
      expect(s.drawingTool).toBe(tool.id);
    }
    expect(gotoSpy).toHaveBeenCalledTimes(DESIGN_TOOL_OPTIONS.length);
  });

  it('tool action details document the numeric shortcut', () => {
    for (const tool of DESIGN_TOOL_OPTIONS) {
      expect(byId(`map-tool-${tool.id}`).detail).toContain(`(${tool.shortcut})`);
    }
  });

  it('snap toggle flips snapEnabled both ways without navigating', () => {
    byId('map-toggle-snap').run();
    expect(get(mapViewStore).snapEnabled).toBe(false);
    byId('map-toggle-snap').run();
    expect(get(mapViewStore).snapEnabled).toBe(true);
    expect(gotoSpy).not.toHaveBeenCalled();
  });

  it('measure toggle flips showMeasurements both ways without navigating', () => {
    byId('map-toggle-measure').run();
    expect(get(mapViewStore).showMeasurements).toBe(true);
    byId('map-toggle-measure').run();
    expect(get(mapViewStore).showMeasurements).toBe(false);
    expect(gotoSpy).not.toHaveBeenCalled();
  });

  it('documents the X and M hotkeys in the toggle action details', () => {
    expect(byId('map-toggle-snap').detail).toContain('(X)');
    expect(byId('map-toggle-measure').detail).toContain('(M)');
  });
});
