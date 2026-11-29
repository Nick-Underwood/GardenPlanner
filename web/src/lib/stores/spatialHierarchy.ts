import { writable, derived, get } from 'svelte/store';
import { api } from '../api.js';
import { mapViewStore } from './mapView.js';
import type { Homestead, Parcel, Zone } from '../types.js';

/**
 * Spatial hierarchy state (Phase H1 / HOMESTEAD-102 foundation).
 * Holds the homestead → parcels → zones tree for the active garden and
 * exposes level-of-detail helpers used by the multi-scale canvas host.
 *
 * The API contract for `api.design.spatial.get` returns the REAL shapes
 * defined at types.ts ~line 280 (Homestead/Parcel/Zone with boundaryGeoJson
 * + metadata), not the stale PostGIS `GeoJSON.Geometry` interfaces above it.
 */

export interface SpatialHierarchy {
  homestead: Homestead | null;
  parcels: Parcel[];
  zones: Zone[];
}

export type ScaleMode = 'bed' | 'zone' | 'parcel' | 'homestead';

const SCALE_ORDER: ScaleMode[] = ['bed', 'zone', 'parcel', 'homestead'];

/**
 * HOMESTEAD-103: which snap sources are meaningful at each multi-scale level.
 *
 * The per-bed cell grid only makes sense at bed scale. At coarser scales the
 * user is working with parcel/zone boundary geometry, so the cell grid is
 * suppressed and snapping targets parcel/zone vertices/edges instead. Kept
 * pure + exported so both the page (currentSnapState) and tests can use it.
 */
export type SnapEligibility = {
  grid: boolean;
  vertex: boolean;
  edge: boolean;
  center: boolean;
  intersection: boolean;
};

export function snapEligibilityForScale(mode: ScaleMode): SnapEligibility {
  if (mode === 'bed') {
    return { grid: true, vertex: true, edge: true, center: true, intersection: true };
  }
  // zone | parcel | homestead: cell grid is meaningless; boundary geometry wins.
  return { grid: false, vertex: true, edge: true, center: true, intersection: false };
}

function createSpatialHierarchyStore() {
  const store = writable<SpatialHierarchy>({
    homestead: null,
    parcels: [],
    zones: [],
  });
  const { subscribe, set } = store;

  return {
    subscribe,

    /** Replace the entire hierarchy (e.g. after a successful load). */
    setHierarchy: (next: SpatialHierarchy) => set(next),

    /** Clear hierarchy (e.g. on garden switch / logout). */
    clear: () => set({ homestead: null, parcels: [], zones: [] }),

    /**
     * Fetch the spatial hierarchy for a garden from the API and store it.
     * The endpoint auto-creates the homestead if missing (idempotent), so
     * this is safe to call on every garden load.
     */
    load: async (gardenId: number): Promise<SpatialHierarchy> => {
      const data = await api.gardens.design.spatial.get(gardenId);
      const hierarchy: SpatialHierarchy = {
        homestead: data.homestead ?? null,
        parcels: data.parcels ?? [],
        zones: data.zones ?? [],
      };
      set(hierarchy);
      return hierarchy;
    },

    /** Parcels belonging to a given homestead id. */
    parcelsFor: (homesteadId: number): Parcel[] =>
      get(store).parcels.filter((p) => p.homesteadId === homesteadId),

    /** Zones belonging to a given parcel id. */
    zonesFor: (parcelId: number): Zone[] =>
      get(store).zones.filter((z) => z.parcelId === parcelId),

    /**
     * HOMESTEAD-201: create a parcel inside the active homestead and refresh the
     * hierarchy from the API so the new parcel appears in the LOD layer.
     * Accepts an optional GeoJSON boundary (the draw tool produces this shape).
     */
    createParcel: async (
      gardenId: number,
      input: { name: string; parcelType: string; boundaryGeoJson?: string | null; metadata?: Record<string, unknown> },
    ): Promise<Parcel> => {
      const created = await api.gardens.design.spatial.createParcel(gardenId, {
      name: input.name,
      parcelType: input.parcelType,
      boundaryGeoJson: input.boundaryGeoJson ?? undefined,
      metadata: input.metadata ?? undefined,
      });
      // Refresh so server-assigned ids/centroids are reflected.
      await spatialHierarchyStore.load(gardenId);
      return created;
    },

    /**
     * HOMESTEAD-202 (foundation): create a zone inside a parcel and refresh.
     * Defined here so the zone flow reuses the same refresh path.
     */
    createZone: async (
      gardenId: number,
      input: { parcelId: number; name?: string; zoneType?: string; boundaryGeoJson?: string | null; metadata?: Record<string, unknown> },
    ): Promise<Zone> => {
      const created = await api.gardens.design.spatial.createZone(gardenId, {
      parcelId: input.parcelId,
      name: input.name,
      zoneType: input.zoneType,
      boundaryGeoJson: input.boundaryGeoJson ?? undefined,
      metadata: input.metadata ?? undefined,
      });
      await spatialHierarchyStore.load(gardenId);
      return created;
    },

    /**
     * ADR-0004 H3: human-readable location label for an entity linked to a
     * parcel/zone. Pure + exported so pages (tasks, today, observations) and
     * tests can use the single source of truth.
     */
    locationLabel: (entity: { parcelId?: number | null; zoneId?: number | null }): string | null => {
      const { parcels, zones } = get(store);
      if (entity.parcelId == null && entity.zoneId == null) return null;
      const parcel = parcels.find((p) => p.id === entity.parcelId);
      const zone = zones.find((z) => z.id === entity.zoneId);
      if (zone) return `📍 ${parcel ? parcel.name + ' › ' : ''}${zone.name}`;
      if (parcel) return `📍 ${parcel.name}`;
      return null;
    },
  };
}

export const spatialHierarchyStore = createSpatialHierarchyStore();

/**
 * Level-of-detail targets derived from the active scale mode
 * (`mapViewStore.spatialScaleMode`, which the viewport zoom drives).
 * Used by the multi-scale canvas host to decide which layers/entities to
 * render at a given zoom (HOMESTEAD-102 LOD renderer).
 *
 * - bed:       only the active garden grid + design entities
 * - zone:      garden grid + zones + design entities
 * - parcel:    parcel outlines + zones + gardens
 * - homestead: full tree — homestead boundary + parcels + zones
 */
export const levelOfDetail = derived(
  mapViewStore,
  ($map) => {
    const mode = $map.spatialScaleMode;
    return {
      mode,
      showGardenGrid: true,
      showZones: mode === 'zone' || mode === 'parcel' || mode === 'homestead',
      showParcels: mode === 'parcel' || mode === 'homestead',
      showHomesteadBoundary: mode === 'homestead',
      // How many ancestor levels to expand when rendering the tree.
      expandDepth: Math.max(0, SCALE_ORDER.indexOf(mode)),
    };
  },
);

/** Zoom thresholds (as fractions of base zoom) that map to a scale mode. */
const ZOOM_TO_MODE: Array<{ max: number; mode: ScaleMode }> = [
  { max: 0.6, mode: 'homestead' },
  { max: 1.1, mode: 'parcel' },
  { max: 2.2, mode: 'zone' },
  { max: Infinity, mode: 'bed' },
];

/** Derive the appropriate scale mode from a viewport zoom factor. */
export function scaleModeForZoom(zoom: number): ScaleMode {
  const z = Number.isFinite(zoom) ? zoom : 1;
  for (const { max, mode } of ZOOM_TO_MODE) {
    if (z <= max) return mode;
  }
  return 'bed';
}

/** The next coarser (zoom-out) scale mode, or the same mode at the extremes. */
export function coarserScaleMode(mode: ScaleMode): ScaleMode {
  const idx = SCALE_ORDER.indexOf(mode);
  return SCALE_ORDER[Math.min(SCALE_ORDER.length - 1, idx + 1)] ?? mode;
}

/** The next finer (zoom-in) scale mode, or the same mode at the finest level. */
export function finerScaleMode(mode: ScaleMode): ScaleMode {
  const idx = SCALE_ORDER.indexOf(mode);
  return SCALE_ORDER[Math.max(0, idx - 1)] ?? mode;
}
