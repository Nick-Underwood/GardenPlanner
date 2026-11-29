import { get, writable } from 'svelte/store';
import type { Garden, GardenCell, DesignDoc, DesignLayer, DesignEntity } from '../types.js';

function createGardenStore() {
  const { subscribe, set, update } = writable<{
    garden: Garden | null;
    cells: GardenCell[];
    loading: boolean;
    error: string | null;
    designDoc: DesignDoc | null;
    designLayers: DesignLayer[];
    designEntities: DesignEntity[];
    designDirty: boolean;
    autosaveEnabled: boolean;
  }>({
    garden: null,
    cells: [],
    loading: false,
    error: null,
    designDoc: null,
    designLayers: [],
    designEntities: [],
    designDirty: false,
    autosaveEnabled: true,
  });

  return {
    subscribe,
    set,
    setGarden: (garden: Garden) => update((s) => ({ ...s, garden })),
    setCells: (cells: GardenCell[]) => update((s) => ({ ...s, cells })),
    setLoading: (loading: boolean) => update((s) => ({ ...s, loading })),
    setError: (error: string | null) => update((s) => ({ ...s, error })),

    // Design state management
    setDesignDoc: (designDoc: DesignDoc | null) => update((s) => ({ ...s, designDoc })),
    setDesignLayers: (designLayers: DesignLayer[]) => update((s) => ({ ...s, designLayers })),
    setDesignEntities: (designEntities: DesignEntity[]) => update((s) => ({ ...s, designEntities })),
    setDesignDirty: (dirty: boolean) => update((s) => ({ ...s, designDirty: dirty })),
    setAutosaveEnabled: (enabled: boolean) => update((s) => ({ ...s, autosaveEnabled: enabled })),

    // Helpers for design state mutations
    updateEntity: (entityId: number, patch: Partial<DesignEntity>) => {
      update((s) => ({
        ...s,
        designEntities: s.designEntities.map((e) => (e.id === entityId ? { ...e, ...patch } : e)),
        designDirty: true,
      }));
    },

    deleteEntity: (entityId: number) => {
      update((s) => ({
        ...s,
        designEntities: s.designEntities.filter((e) => e.id !== entityId),
        designDirty: true,
      }));
    },

    addEntity: (entity: DesignEntity) => {
      update((s) => ({
        ...s,
        designEntities: [...s.designEntities, entity],
        designDirty: true,
      }));
    },

    updateLayer: (layerId: number, patch: Partial<DesignLayer>) => {
      update((s) => ({
        ...s,
        designLayers: s.designLayers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
        designDirty: true,
      }));
    },

    deleteLayer: (layerId: number) => {
      update((s) => ({
        ...s,
        designLayers: s.designLayers.filter((l) => l.id !== layerId),
        designEntities: s.designEntities.filter((e) => e.designLayerId !== layerId),
        designDirty: true,
      }));
    },

    addLayer: (layer: DesignLayer) => {
      update((s) => ({
        ...s,
        designLayers: [...s.designLayers, layer],
        designDirty: true,
      }));
    },

    updateCell: (row: number, col: number, patch: Partial<GardenCell>) => {
      update((s) => ({
        ...s,
        cells: s.cells.map((c) => (c.row === row && c.col === col ? { ...c, ...patch } : c)),
      }));
    },

    getCellAt: (row: number, col: number) => {
      const state = get({ subscribe } as ReturnType<typeof createGardenStore>);
      return state.cells.find((c) => c.row === row && c.col === col) ?? null;
    },
  };
}

export const gardenStore = createGardenStore();
