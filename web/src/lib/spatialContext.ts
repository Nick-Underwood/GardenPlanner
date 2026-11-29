import type { Zone } from './types.js';

export type SpatialSelectionScope = {
  type: 'homestead' | 'parcel' | 'zone' | null;
  id: number | null;
  name: string;
};

export function buildSpatialContextProperties(
  selectedScope: SpatialSelectionScope,
  zones: Zone[]
): Record<string, unknown> {
  if (!selectedScope.type) return {};

  const base: Record<string, unknown> = {
    spatialScopeType: selectedScope.type,
    spatialScopeName: selectedScope.name,
  };

  if (selectedScope.type === 'parcel') {
    base.parcelId = selectedScope.id;
  }

  if (selectedScope.type === 'zone') {
    base.zoneId = selectedScope.id;
    const zone = zones.find((item) => item.id === selectedScope.id);
    if (zone) base.parcelId = zone.parcelId;
  }

  return base;
}
