/**
 * Spatial context store — tracks current homestead, parcel, and zone selection.
 * Phase H1: simple selection state. Phase H2 will add map canvas integration.
 */

import { writable, derived } from 'svelte/store';
import type { Homestead, Parcel, Zone } from '../types.js';

interface SpatialContext {
  homesteads: Homestead[];
  parcels: Parcel[];
  zones: Zone[];
  selectedHomesteadId: number | null;
  selectedParcelId: number | null;
  selectedZoneId: number | null;
  loading: boolean;
}

const initialState: SpatialContext = {
  homesteads: [],
  parcels: [],
  zones: [],
  selectedHomesteadId: null,
  selectedParcelId: null,
  selectedZoneId: null,
  loading: false,
};

function createSpatialStore() {
  const { subscribe, set, update } = writable<SpatialContext>(initialState);

  return {
    subscribe,
    set,
    update,

    // Set entities
    setHomesteads: (homesteads: Homestead[]) =>
      update((s) => ({ ...s, homesteads })),
    setParcels: (parcels: Parcel[]) =>
      update((s) => ({ ...s, parcels })),
    setZones: (zones: Zone[]) =>
      update((s) => ({ ...s, zones })),

    // Selection
    selectHomestead: (id: number | null) =>
      update((s) => ({ ...s, selectedHomesteadId: id, selectedParcelId: null, selectedZoneId: null })),
    selectParcel: (id: number | null) =>
      update((s) => ({ ...s, selectedParcelId: id, selectedZoneId: null })),
    selectZone: (id: number | null) =>
      update((s) => ({ ...s, selectedZoneId: id })),

    // Loading state
    setLoading: (loading: boolean) =>
      update((s) => ({ ...s, loading })),

    // Reset
    reset: () => set(initialState),
  };
}

export const spatialStore = createSpatialStore();

// Derived stores for selected entities
export const selectedHomestead = derived(
  spatialStore,
  ($s) => $s.homesteads.find((h) => h.id === $s.selectedHomesteadId) ?? null
);

export const selectedParcel = derived(
  spatialStore,
  ($s) => $s.parcels.find((p) => p.id === $s.selectedParcelId) ?? null
);

export const selectedZone = derived(
  spatialStore,
  ($s) => $s.zones.find((z) => z.id === $s.selectedZoneId) ?? null
);

// Filtered parcels (for selected homestead)
export const currentParcels = derived(
  spatialStore,
  ($s) => $s.selectedHomesteadId
    ? $s.parcels.filter((p) => p.homesteadId === $s.selectedHomesteadId)
    : []
);

// Filtered zones (for selected parcel)
export const currentZones = derived(
  spatialStore,
  ($s) => $s.selectedParcelId
    ? $s.zones.filter((z) => z.parcelId === $s.selectedParcelId)
    : []
);
