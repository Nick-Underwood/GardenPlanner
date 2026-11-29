// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { mapViewStore } from '../stores/mapView.js';

describe('mapView drawing session lifecycle (behavioral)', () => {
  beforeEach(() => {
    mapViewStore.set({
      mode: 'design-studio',
      drawingTool: 'select',
      isDrawing: false,
      draftTool: null,
      draftPoints: [],
      hoverPoint: null,
      activeLayerId: 1,
      snapEnabled: true,
      snapToGrid: true,
      snapToVertex: true,
      snapToEdge: true,
      snapToCenter: true,
      snapToIntersection: false,
      // minimal rest so the persisted store shape is satisfied
      layer: 'all',
      growthStage: 'mature',
      showGrid: true,
      showPlants: false,
      showSun: false,
      showOrganic: true,
      showSlope: true,
      showContours: false,
      stylePack: 'default',
      mode_legacy: 'quick-paint',
      selectedCellId: null,
      selectedDesignEntityId: null,
      viewportZoom: 1,
      viewportPanX: 0,
      viewportPanY: 0,
      layerVisibility: {},
      selectedTool: null,
      spatialScaleMode: 'grid',
    } as any);
  });

  it('beginDraw sets isDrawing + draftTool and clears stale points', () => {
    mapViewStore.set({ ...get(mapViewStore), draftPoints: [{ x: 9, y: 9, snapped: false, kind: 'grid' }] } as any);
    mapViewStore.beginDraw('polygon');
    const s = get(mapViewStore);
    expect(s.isDrawing).toBe(true);
    expect(s.draftTool).toBe('polygon');
    expect(s.draftPoints).toEqual([]);
  });

  it('appendDraftPoint accumulates snapped vertices', () => {
    mapViewStore.beginDraw('polygon');
    mapViewStore.appendDraftPoint({ x: 10, y: 10, snapped: true, kind: 'grid' });
    mapViewStore.appendDraftPoint({ x: 110, y: 10, snapped: true, kind: 'edge' });
    const pts = get(mapViewStore).draftPoints;
    expect(pts).toHaveLength(2);
    expect(pts[1]).toMatchObject({ x: 110, y: 10, kind: 'edge' });
  });

  it('setHoverPoint updates the live preview point', () => {
    mapViewStore.beginDraw('polyline');
    mapViewStore.setHoverPoint({ x: 42, y: 42 });
    expect(get(mapViewStore).hoverPoint).toEqual({ x: 42, y: 42 });
  });

  it('clearDraft resets session but keeps tool/mode', () => {
    mapViewStore.beginDraw('circle');
    mapViewStore.appendDraftPoint({ x: 50, y: 50, snapped: false, kind: 'free' });
    mapViewStore.clearDraft();
    const s = get(mapViewStore);
    expect(s.isDrawing).toBe(false);
    expect(s.draftTool).toBeNull();
    expect(s.draftPoints).toEqual([]);
    expect(s.hoverPoint).toBeNull();
  });

  it('cancelDraw resets the session (alias of clearDraft)', () => {
    mapViewStore.beginDraw('polygon');
    mapViewStore.appendDraftPoint({ x: 1, y: 1, snapped: false, kind: 'free' });
    mapViewStore.cancelDraw();
    const s = get(mapViewStore);
    expect(s.isDrawing).toBe(false);
    expect(s.draftPoints).toEqual([]);
  });

  it('drawing session is NOT persisted to localStorage', () => {
    mapViewStore.beginDraw('polygon');
    mapViewStore.appendDraftPoint({ x: 5, y: 5, snapped: false, kind: 'free' });
    const raw = localStorage.getItem('gardenplanner.map-view');
    expect(raw).not.toContain('"isDrawing"');
    expect(raw).not.toContain('"draftPoints"');
    expect(raw).toContain('"snapEnabled"');
  });
});

describe('MAP-302 measurement overlay state', () => {
  beforeEach(() => {
    mapViewStore.update((s) => ({ ...s, showMeasurements: false }) as any);
  });

  it('toggleMeasurements flips the flag on and off', () => {
    expect(get(mapViewStore).showMeasurements).toBe(false);
    mapViewStore.toggleMeasurements();
    expect(get(mapViewStore).showMeasurements).toBe(true);
    mapViewStore.toggleMeasurements();
    expect(get(mapViewStore).showMeasurements).toBe(false);
  });

  it('showMeasurements is persisted to localStorage', () => {
    mapViewStore.toggleMeasurements();
    const raw = localStorage.getItem('gardenplanner.map-view');
    expect(raw).toContain('"showMeasurements":true');
  });

  it('toggling measurements does not disturb an active drawing session', () => {
    mapViewStore.beginDraw('polyline');
    mapViewStore.appendDraftPoint({ x: 3, y: 4, snapped: true, kind: 'grid' });
    mapViewStore.toggleMeasurements();
    const s = get(mapViewStore);
    expect(s.showMeasurements).toBe(true);
    expect(s.isDrawing).toBe(true);
    expect(s.draftTool).toBe('polyline');
    expect(s.draftPoints).toHaveLength(1);
  });
});
