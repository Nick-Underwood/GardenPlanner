import { describe, expect, it, beforeEach } from 'vitest';
import { spatialHierarchyStore } from '$lib/stores/spatialHierarchy.js';
import type { Parcel, Zone } from '$lib/types.js';

/**
 * ADR-0004 H3: behavioral coverage for the shared spatial location-label
 * resolver used by the tasks, today, and observations pages.
 */
describe('spatialHierarchyStore.locationLabel (ADR-0004 H3)', () => {
  const parcel: Parcel = {
    id: 1,
    homesteadId: 1,
    userId: 1,
    name: 'Vegetable Garden',
    parcelType: 'garden',
    boundaryGeoJson: '',
    centroidLat: null,
    centroidLng: null,
    metadata: {},
    createdAt: '',
    updatedAt: '',
  };
  const zone: Zone = {
    id: 2,
    parcelId: 1,
    userId: 1,
    name: 'Bed A',
    zoneType: 'bed',
    gardenId: null,
    geometry: null,
    notes: null,
    boundaryGeoJson: '',
    metadata: {},
    createdAt: '',
    updatedAt: '',
  };

  beforeEach(() => {
    spatialHierarchyStore.setHierarchy({ homestead: null, parcels: [parcel], zones: [zone] });
  });

  it('returns null when no spatial link is set', () => {
    expect(spatialHierarchyStore.locationLabel({ parcelId: null, zoneId: null })).toBeNull();
  });

  it('labels a parcel-only link', () => {
    expect(spatialHierarchyStore.locationLabel({ parcelId: 1, zoneId: null })).toBe('📍 Vegetable Garden');
  });

  it('labels a zone link with its parent parcel prefix', () => {
    expect(spatialHierarchyStore.locationLabel({ parcelId: 1, zoneId: 2 })).toBe('📍 Vegetable Garden › Bed A');
  });

  it('labels a zone link even without an explicit parcelId', () => {
    expect(spatialHierarchyStore.locationLabel({ parcelId: null, zoneId: 2 })).toBe('📍 Bed A');
  });

  it('returns null for an unknown parcel id', () => {
    expect(spatialHierarchyStore.locationLabel({ parcelId: 999, zoneId: null })).toBeNull();
  });
});
