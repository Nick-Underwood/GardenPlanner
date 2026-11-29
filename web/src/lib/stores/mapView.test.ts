import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';

// HOMESTEAD-301: save/restore scale mode + viewport across reloads.
// The store persists to localStorage under 'gardenplanner.map-view' and
// restores on init (browser only). We simulate a reload by re-importing
// the module with a pre-seeded localStorage.

const STORAGE_KEY = 'gardenplanner.map-view';

// Minimal localStorage mock shared across the test.
const store = new Map<string, string>();
class LocalStorageMock {
  getItem(k: string) {
    return store.has(k) ? (store.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    store.set(k, v);
  }
  removeItem(k: string) {
    store.delete(k);
  }
  clear() {
    store.clear();
  }
}

// Force browser=true so the store actually reads/writes localStorage.
vi.mock('$app/environment', () => ({ browser: true }));

// Provide a global localStorage before the module under test imports it.
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: LocalStorageMock }).localStorage =
    new LocalStorageMock() as unknown as Storage;
});

async function loadMapViewStore() {
  // Re-import fresh so init reads the current localStorage contents.
  vi.resetModules();
  return import('./mapView.js');
}

describe('mapView scale-mode persistence (HOMESTEAD-301)', () => {
  it('restores spatialScaleMode and viewport from a prior save', async () => {
    // Simulate a previously-saved session at the parcel scale + panned/zoomed.
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        spatialScaleMode: 'parcel',
        viewportZoom: 0.9,
        viewportPanX: 120,
        viewportPanY: -40,
      }),
    );

    const { mapViewStore } = await loadMapViewStore();
    const state = get(mapViewStore);
    expect(state.spatialScaleMode).toBe('parcel');
    expect(state.viewportZoom).toBe(0.9);
    expect(state.viewportPanX).toBe(120);
    expect(state.viewportPanY).toBe(-40);
  });

  it('defaults to bed scale when nothing was stored', async () => {
    const { mapViewStore } = await loadMapViewStore();
    const state = get(mapViewStore);
    expect(state.spatialScaleMode).toBe('bed');
    expect(state.viewportZoom).toBe(1);
  });

  it('setScaleMode persists the new mode to localStorage', async () => {
    const { mapViewStore } = await loadMapViewStore();
    mapViewStore.setScaleMode('homestead');
    expect(get(mapViewStore).spatialScaleMode).toBe('homestead');

    const saved = JSON.parse(store.get(STORAGE_KEY) as string);
    expect(saved.spatialScaleMode).toBe('homestead');
  });

  it('zoomToScaleMode persists both mode and nominal zoom', async () => {
    const { mapViewStore } = await loadMapViewStore();
    mapViewStore.zoomToScaleMode('zone');
    const state = get(mapViewStore);
    expect(state.spatialScaleMode).toBe('zone');
    expect(state.viewportZoom).toBe(1.6);

    const saved = JSON.parse(store.get(STORAGE_KEY) as string);
    expect(saved.spatialScaleMode).toBe('zone');
    expect(saved.viewportZoom).toBe(1.6);
  });

  it('round-trips through a simulated reload (save -> reload -> restore)', async () => {
    // Session 1: user navigates to parcel, pans, then "reloads".
    const first = await loadMapViewStore();
    first.mapViewStore.zoomToScaleMode('parcel');
    first.mapViewStore.update((s) => ({ ...s, viewportPanX: 250, viewportPanY: 75 }));

    // Sanity: written to storage.
    expect(store.has(STORAGE_KEY)).toBe(true);

    // Session 2: fresh module load reads the persisted blob.
    const second = await loadMapViewStore();
    const restored = get(second.mapViewStore);
    expect(restored.spatialScaleMode).toBe('parcel');
    expect(restored.viewportZoom).toBe(0.9);
    expect(restored.viewportPanX).toBe(250);
    expect(restored.viewportPanY).toBe(75);
  });
});

describe('mapView per-garden snapshot (HOMESTEAD-302)', () => {
  it('persists to a garden-scoped key when a garden is active', async () => {
    const { mapViewStore } = await loadMapViewStore();
    // activate garden 7, then change scale mode
    mapViewStore.setActiveGarden(7);
    mapViewStore.setScaleMode('parcel');
    expect(store.has('gardenplanner.map-view.7')).toBe(true);
    const saved = JSON.parse(store.get('gardenplanner.map-view.7') as string);
    expect(saved.spatialScaleMode).toBe('parcel');
  });

  it('isolates snapshots across gardens', async () => {
    const { mapViewStore } = await loadMapViewStore();
    mapViewStore.setActiveGarden(11);
    mapViewStore.setScaleMode('zone');
    mapViewStore.zoomToScaleMode('zone');

    mapViewStore.setActiveGarden(12);
    mapViewStore.setScaleMode('homestead');
    mapViewStore.zoomToScaleMode('homestead');

    const g11 = JSON.parse(store.get('gardenplanner.map-view.11') as string);
    const g12 = JSON.parse(store.get('gardenplanner.map-view.12') as string);
    expect(g11.spatialScaleMode).toBe('zone');
    expect(g11.viewportZoom).toBe(1.6);
    expect(g12.spatialScaleMode).toBe('homestead');
    expect(g12.viewportZoom).toBe(0.5);
  });

  it('setActiveGarden restores that garden previously saved snapshot', async () => {
    const { mapViewStore } = await loadMapViewStore();
    // Seed garden 21 snapshot directly, then activate it.
    store.set(
      'gardenplanner.map-view.21',
      JSON.stringify({ spatialScaleMode: 'parcel', viewportZoom: 0.9, viewportPanX: 5, viewportPanY: 6 }),
    );
    mapViewStore.setActiveGarden(21);
    const state = get(mapViewStore);
    expect(state.spatialScaleMode).toBe('parcel');
    expect(state.viewportZoom).toBe(0.9);
    expect(state.viewportPanX).toBe(5);
    expect(state.viewportPanY).toBe(6);
  });

  it('falls back to the legacy single-blob key when no garden snapshot exists', async () => {
    const { mapViewStore } = await loadMapViewStore();
    store.set(
      'gardenplanner.map-view',
      JSON.stringify({ spatialScaleMode: 'homestead', viewportZoom: 0.5 }),
    );
    mapViewStore.setActiveGarden(999); // no per-garden key seeded
    const state = get(mapViewStore);
    expect(state.spatialScaleMode).toBe('homestead');
    expect(state.viewportZoom).toBe(0.5);
  });
});
