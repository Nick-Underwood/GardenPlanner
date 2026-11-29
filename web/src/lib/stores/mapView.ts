import { browser } from '$app/environment';
import { writable } from 'svelte/store';
import type { CanvasLayer, DesignTool, GrowthStage } from '../types.js';
import { STYLE_PACK_IDS } from '../stylePacks.js';
import type { Point } from '../geometry.js';

// HOMESTEAD-302: persist scale mode + viewport *per garden* so switching
// gardens restores the correct view instead of a single shared blob.
const LEGACY_KEY = 'gardenplanner.map-view';
function storageKey(gardenId: number | null): string {
  return gardenId == null ? LEGACY_KEY : `gardenplanner.map-view.${gardenId}`;
}

export type DraftPoint = Point & { snapped: boolean; kind: string };

type MapViewState = {
  mode: 'quick-paint' | 'design-studio';
  drawingTool: DesignTool;
  // In-progress free-form drawing session (not yet persisted)
  isDrawing: boolean;
  draftTool: Exclude<DesignTool, 'select'> | null;
  draftPoints: DraftPoint[];
  hoverPoint: Point | null;
  // Layer management
  activeLayerId: number | null;
  layerVisibility: Record<number, boolean>;
  // Snap and grid settings
  snapEnabled: boolean;
  snapToGrid: boolean;
  snapToVertex: boolean;
  snapToEdge: boolean;
  snapToCenter: boolean;
  snapToIntersection: boolean;
  // Grid display
  layer: CanvasLayer;
  growthStage: GrowthStage;
  selectedCellId: string | null;
  selectedDesignEntityId: number | null;
  showGrid: boolean;
  showPlants: boolean;
  showSun: boolean;
  showRotation: boolean;
  showOrganic: boolean;
  showSlope: boolean;
  showContours: boolean;
  // MAP-302: dimensions & measurement overlay (persisted preference)
  showMeasurements: boolean;
  // Presentation style pack (MAP-4 / #80). null = canonical look. Purely visual.
  stylePack: string | null;
  // Multi-scale viewport state (homestead uplift)
  viewportZoom: number;
  viewportPanX: number;
  viewportPanY: number;
  spatialScaleMode: 'bed' | 'zone' | 'parcel' | 'homestead';
};

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asOneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

// Multi-scale viewport zoom bounds (fractions of base zoom).
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

function readStoredMapView(gardenId: number | null): Partial<MapViewState> {
  if (!browser) return {};

  try {
    // Prefer this garden's dedicated snapshot; fall back to the legacy
    // single-blob key so pre-HOMESTEAD-302 sessions still restore.
    const raw =
      localStorage.getItem(storageKey(gardenId)) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<MapViewState>;
    return {
      mode: asOneOf(parsed.mode, ['quick-paint', 'design-studio']),
      drawingTool: asOneOf(parsed.drawingTool, ['select', 'polygon', 'polyline', 'curve', 'circle']),
      layer: asOneOf(parsed.layer, ['terrain', 'sun', 'irrigation', 'rotation', 'slope']),
      growthStage: asOneOf(parsed.growthStage, ['seedling', 'midlife', 'mature']),
      snapEnabled: asBoolean(parsed.snapEnabled),
      snapToGrid: asBoolean(parsed.snapToGrid),
      snapToVertex: asBoolean(parsed.snapToVertex),
      snapToEdge: asBoolean(parsed.snapToEdge),
      snapToCenter: asBoolean(parsed.snapToCenter),
      snapToIntersection: asBoolean(parsed.snapToIntersection),
      showMeasurements: asBoolean(parsed.showMeasurements),
      viewportZoom: asFiniteNumber(parsed.viewportZoom),
      viewportPanX: asFiniteNumber(parsed.viewportPanX),
      viewportPanY: asFiniteNumber(parsed.viewportPanY),
      spatialScaleMode: asOneOf(parsed.spatialScaleMode, ['bed', 'zone', 'parcel', 'homestead']),
      stylePack: (typeof parsed.stylePack === 'string' && STYLE_PACK_IDS.includes(parsed.stylePack))
        ? parsed.stylePack
        : undefined,
    };
  } catch {
    return {};
  }
}

const defaults: MapViewState = {
  // Design mode defaults to quick-paint for backward compat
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
  // Grid defaults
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
};

function persistMapViewState(state: MapViewState, gardenId: number | null) {
  if (!browser) return;

  try {
    localStorage.setItem(
      storageKey(gardenId),
      JSON.stringify({
        mode: state.mode,
        drawingTool: state.drawingTool,
        layer: state.layer,
        growthStage: state.growthStage,
        snapEnabled: state.snapEnabled,
        snapToGrid: state.snapToGrid,
        snapToVertex: state.snapToVertex,
        snapToEdge: state.snapToEdge,
        snapToCenter: state.snapToCenter,
        snapToIntersection: state.snapToIntersection,
        showMeasurements: state.showMeasurements,
        viewportZoom: state.viewportZoom,
        viewportPanX: state.viewportPanX,
        viewportPanY: state.viewportPanY,
        spatialScaleMode: state.spatialScaleMode,
        stylePack: state.stylePack,
      }),
    );
  } catch {
    // Ignore storage write failures so navigation/render still succeeds.
  }
}

// HOMESTEAD-302: the garden whose snapshot is currently active; null = legacy.
let activeGardenId: number | null = null;

const store = writable<MapViewState>({
  ...defaults,
  ...readStoredMapView(activeGardenId),
});

export const mapViewStore = {
  subscribe: store.subscribe,
  set: (state: MapViewState) => {
    persistMapViewState(state, activeGardenId);
    store.set(state);
  },
  update: (updater: (state: MapViewState) => MapViewState) => {
    store.update((state) => {
      const next = updater(state);
      persistMapViewState(next, activeGardenId);
      return next;
    });
  },
  /** Begin a free-form drawing session for the given tool. */
  beginDraw: (tool: Exclude<DesignTool, 'select'>) => {
    mapViewStore.update((state) => ({
      ...state,
      isDrawing: true,
      draftTool: tool,
      draftPoints: [],
      hoverPoint: null,
    }));
  },
  /** Append a resolved (snapped) point to the in-progress draft. */
  appendDraftPoint: (point: DraftPoint) => {
    mapViewStore.update((state) => ({
      ...state,
      draftPoints: [...state.draftPoints, point],
    }));
  },
  /** Update the live hover preview point (snapped). */
  setHoverPoint: (point: Point | null) => {
    mapViewStore.update((state) => ({ ...state, hoverPoint: point }));
  },
  /** Cancel the in-progress drawing session, discarding draft points. */
  cancelDraw: () => {
    mapViewStore.update((state) => ({
      ...state,
      isDrawing: false,
      draftTool: null,
      draftPoints: [],
      hoverPoint: null,
    }));
  },
  /** Clear draft state after a successful commit (keeps the active tool). */
  clearDraft: () => {
    mapViewStore.update((state) => ({
      ...state,
      isDrawing: false,
      draftTool: null,
      draftPoints: [],
      hoverPoint: null,
    }));
  },
  /** MAP-302: toggle the dimensions/measurement overlay (persisted). */
  toggleMeasurements: () => {
    mapViewStore.update((state) => ({
      ...state,
      showMeasurements: !state.showMeasurements,
    }));
  },
  /** HOMESTEAD-102: set the active multi-scale mode (bed→zone→parcel→homestead). */
  setScaleMode: (mode: 'bed' | 'zone' | 'parcel' | 'homestead') => {
    mapViewStore.update((state) => ({
      ...state,
      spatialScaleMode: mode,
    }));
  },
  /**
   * HOMESTEAD-102: snap the viewport zoom/pan to a scale mode's nominal
   * viewport so navigating the spatial hierarchy keeps the camera sensible.
   * Each coarser mode zooms out to reveal more of the property.
   */
  zoomToScaleMode: (mode: 'bed' | 'zone' | 'parcel' | 'homestead') => {
    const NOMINAL_ZOOM: Record<'bed' | 'zone' | 'parcel' | 'homestead', number> = {
      bed: 2.4,
      zone: 1.6,
      parcel: 0.9,
      homestead: 0.5,
    };
    mapViewStore.update((state) => ({
      ...state,
      spatialScaleMode: mode,
      viewportZoom: clampZoom(NOMINAL_ZOOM[mode]),
    }));
  },
  /**
   * HOMESTEAD-302: switch the active garden whose scale-mode/viewport
   * snapshot is read and written. Re-reads that garden's persisted snapshot
   * immediately so the view restores on garden switch (preserving the
   * non-persisted in-memory fields like draft/hover state).
   */
  setActiveGarden: (gardenId: number | null) => {
    activeGardenId = gardenId;
    store.set({ ...defaults, ...readStoredMapView(activeGardenId) });
  },
};
