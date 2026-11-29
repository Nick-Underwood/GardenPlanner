import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  spatialHierarchyStore,
  scaleModeForZoom,
  coarserScaleMode,
  finerScaleMode,
  snapEligibilityForScale,
  type ScaleMode,
} from '$lib/stores/spatialHierarchy.js';
import { mapViewStore } from '$lib/stores/mapView.js';

// Strip vitest env so `$lib` alias + jsdom-free unit run works under vitest.
vi.mock('$lib/api.js', () => ({
  api: {
    gardens: {
      design: {
        spatial: {
          get: vi.fn(),
          createParcel: vi.fn(),
          createZone: vi.fn(),
        },
      },
    },
  },
}));

import { api } from '$lib/api.js';

describe('scaleModeForZoom', () => {
  it('maps a zoomed-in viewport to bed', () => {
    expect(scaleModeForZoom(3.0)).toBe('bed');
  });
  it('maps mid zoom to zone', () => {
    expect(scaleModeForZoom(1.8)).toBe('zone');
  });
  it('maps near-base zoom to parcel', () => {
    expect(scaleModeForZoom(0.9)).toBe('parcel');
  });
  it('maps zoomed-out viewport to homestead', () => {
    expect(scaleModeForZoom(0.3)).toBe('homestead');
  });
  it('defaults non-finite zoom to parcel (neutral zoom 1)', () => {
    expect(scaleModeForZoom(NaN)).toBe('parcel');
  });
});

describe('scale-mode navigation helpers', () => {
  it('coarserScaleMode steps toward homestead', () => {
    expect(coarserScaleMode('bed')).toBe('zone');
    expect(coarserScaleMode('zone')).toBe('parcel');
    expect(coarserScaleMode('parcel')).toBe('homestead');
    expect(coarserScaleMode('homestead')).toBe('homestead'); // terminal
  });
  it('finerScaleMode steps toward bed', () => {
    expect(finerScaleMode('homestead')).toBe('parcel');
    expect(finerScaleMode('parcel')).toBe('zone');
    expect(finerScaleMode('zone')).toBe('bed');
    expect(finerScaleMode('bed')).toBe('bed'); // terminal
  });
});

describe('spatialHierarchyStore', () => {
  beforeEach(() => {
    spatialHierarchyStore.clear();
    mapViewStore.setScaleMode('bed');
  });

  it('loads the hierarchy from the API and stores it', async () => {
    const fake = {
      homestead: { id: 1, gardenId: 7, name: 'Farm', userId: 1, boundaryGeoJson: null, metadata: null } as any,
      parcels: [
        { id: 10, homesteadId: 1, gardenId: 7, name: 'Field', parcelType: 'field', boundaryGeoJson: null, centroidLat: null, centroidLng: null, metadata: null } as any,
      ],
      zones: [
        { id: 20, parcelId: 10, gardenId: 7, name: 'Zone A', zoneType: 'bed', boundaryGeoJson: null, metadata: null } as any,
      ],
    };
    (api.gardens.design.spatial.get as any).mockResolvedValue(fake);

    const result = await spatialHierarchyStore.load(7);
    expect(result.homestead?.id).toBe(1);
    expect(result.parcels).toHaveLength(1);
    expect(result.zones).toHaveLength(1);
  });

  it('filters parcels and zones by parent id', async () => {
    spatialHierarchyStore.setHierarchy({
      homestead: { id: 1, gardenId: 7, name: 'Farm', userId: 1, boundaryGeoJson: null, metadata: null } as any,
      parcels: [
        { id: 10, homesteadId: 1, gardenId: 7, name: 'Field', parcelType: 'field', boundaryGeoJson: null, centroidLat: null, centroidLng: null, metadata: null } as any,
        { id: 11, homesteadId: 2, gardenId: 7, name: 'Other', parcelType: 'field', boundaryGeoJson: null, centroidLat: null, centroidLng: null, metadata: null } as any,
      ],
      zones: [
        { id: 20, parcelId: 10, gardenId: 7, name: 'Zone A', zoneType: 'bed', boundaryGeoJson: null, metadata: null } as any,
        { id: 21, parcelId: 99, gardenId: 7, name: 'Zone B', zoneType: 'bed', boundaryGeoJson: null, metadata: null } as any,
      ],
    });

    expect(spatialHierarchyStore.parcelsFor(1)).toHaveLength(1);
    expect(spatialHierarchyStore.parcelsFor(1)[0].id).toBe(10);
    expect(spatialHierarchyStore.zonesFor(10)).toHaveLength(1);
    expect(spatialHierarchyStore.zonesFor(10)[0].id).toBe(20);
  });

  it('clear resets the hierarchy', () => {
    spatialHierarchyStore.setHierarchy({
      homestead: { id: 1 } as any,
      parcels: [{ id: 10 } as any],
      zones: [{ id: 20 } as any],
    });
    spatialHierarchyStore.clear();
    expect(spatialHierarchyStore.parcelsFor(1)).toHaveLength(0);
  });
});

describe('HOMESTEAD-103 snap eligibility by scale', () => {
  it('enables the per-bed grid only at bed scale', () => {
    expect(snapEligibilityForScale('bed').grid).toBe(true);
    expect(snapEligibilityForScale('zone').grid).toBe(false);
    expect(snapEligibilityForScale('parcel').grid).toBe(false);
    expect(snapEligibilityForScale('homestead').grid).toBe(false);
  });

  it('keeps boundary geometry snapping (vertex/edge/center) at every scale', () => {
    const scales: ScaleMode[] = ['bed', 'zone', 'parcel', 'homestead'];
    for (const s of scales) {
      const e = snapEligibilityForScale(s);
      expect(e.vertex).toBe(true);
      expect(e.edge).toBe(true);
      expect(e.center).toBe(true);
    }
  });

  it('disables intersection snapping at coarse scales (boundary geometry only)', () => {
    expect(snapEligibilityForScale('bed').intersection).toBe(true);
    expect(snapEligibilityForScale('parcel').intersection).toBe(false);
    expect(snapEligibilityForScale('homestead').intersection).toBe(false);
  });
});

describe('HOMESTEAD-201/202 create actions', () => {
  beforeEach(() => {
    spatialHierarchyStore.clear();
    (api.gardens.design.spatial.get as any).mockReset();
    (api.gardens.design.spatial.createParcel as any).mockReset();
    (api.gardens.design.spatial.createZone as any).mockReset();
  });

  it('createParcel posts then refreshes the hierarchy', async () => {
    const created = { id: 30, homesteadId: 1, gardenId: 7, name: 'Field', parcelType: 'field', boundaryGeoJson: null, centroidLat: null, centroidLng: null, metadata: null } as any;
    (api.gardens.design.spatial.createParcel as any).mockResolvedValue(created);
    (api.gardens.design.spatial.get as any).mockResolvedValue({
      homestead: { id: 1 } as any,
      parcels: [created],
      zones: [],
    });

    const result = await spatialHierarchyStore.createParcel(7, { name: 'Field', parcelType: 'field' });

    expect(result.id).toBe(30);
    expect((api.gardens.design.spatial.createParcel as any)).toHaveBeenCalledWith(7, {
      name: 'Field',
      parcelType: 'field',
      boundaryGeoJson: undefined,
      metadata: undefined,
    });
    // Refresh happened so the parcel is now in the store.
    expect(spatialHierarchyStore.parcelsFor(1)).toHaveLength(1);
  });

  it('createParcel forwards an optional GeoJSON boundary', async () => {
    const geo = JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] });
    (api.gardens.design.spatial.createParcel as any).mockResolvedValue({ id: 31 } as any);
    (api.gardens.design.spatial.get as any).mockResolvedValue({ homestead: { id: 1 } as any, parcels: [], zones: [] });

    await spatialHierarchyStore.createParcel(7, { name: 'Orchard', parcelType: 'orchard', boundaryGeoJson: geo });

    expect((api.gardens.design.spatial.createParcel as any)).toHaveBeenCalledWith(7, {
      name: 'Orchard',
      parcelType: 'orchard',
      boundaryGeoJson: geo,
      metadata: undefined,
    });
  });

  it('createZone posts to the right parcel then refreshes', async () => {
    const created = { id: 40, parcelId: 10, gardenId: 7, name: 'Zone A', zoneType: 'bed', boundaryGeoJson: null, metadata: null } as any;
    (api.gardens.design.spatial.createZone as any).mockResolvedValue(created);
    (api.gardens.design.spatial.get as any).mockResolvedValue({
      homestead: { id: 1 } as any,
      parcels: [{ id: 10 } as any],
      zones: [created],
    });

    const result = await spatialHierarchyStore.createZone(7, { parcelId: 10, name: 'Zone A', zoneType: 'bed' });

    expect(result.id).toBe(40);
    expect((api.gardens.design.spatial.createZone as any)).toHaveBeenCalledWith(7, {
      parcelId: 10,
      name: 'Zone A',
      zoneType: 'bed',
      boundaryGeoJson: undefined,
      metadata: undefined,
    });
    expect(spatialHierarchyStore.zonesFor(10)).toHaveLength(1);
  });
});


