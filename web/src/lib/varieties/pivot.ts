import type { Planting, SeedListing, Variety, PlantCategory, CropFamily, WaterNeed, SourceConfidence, PlantTemplate } from '$lib/types.js';

export type DepletionRisk = 'normal' | 'watch' | 'high';

export interface VarietyPivotRow {
  variety: Variety;
  listingCount: number;
  activePlantings: number;
  risk: DepletionRisk;
  reorderHint: string;
}

// Plant Library specific types and sorting
export type PlantLibrarySort = 'name-asc' | 'name-desc' | 'days-asc' | 'days-desc';

export interface PlantWithDays extends PlantTemplate {
  daysToMaturityMin: number | null;
  daysToMaturityMax: number | null;
}

export function calculateDepletionRisk(activePlantings: number, listingCount: number): DepletionRisk {
  if (activePlantings >= 2 && listingCount === 0) return 'high';
  if (activePlantings >= 2 && listingCount <= 1) return 'watch';
  return 'normal';
}

export function buildVarietyPivotRows(
  varieties: Variety[],
  seedListings: SeedListing[],
  plantings: Planting[],
): VarietyPivotRow[] {
  return varieties.map((variety) => {
    const listingCount = seedListings.filter((listing) =>
      listing.varietyId === variety.id ||
      (!!listing.varietyName && listing.varietyName.toLowerCase() === variety.name.toLowerCase()),
    ).length;

    const activePlantings = plantings.filter((planting) =>
      planting.varietyId === variety.id && planting.status !== 'done' && planting.status !== 'failed',
    ).length;

    const risk = calculateDepletionRisk(activePlantings, listingCount);
    const reorderHint = risk === 'high'
      ? 'No vendor coverage for active usage. Add or reorder seed sources now.'
      : risk === 'watch'
        ? 'Limited vendor coverage. Review inventory and add backup source.'
        : 'Coverage is healthy for current usage.';

    return { variety, listingCount, activePlantings, risk, reorderHint };
  });
}

/**
 * Sort plants for the Plant Library.
 * Sorts by name (alphabetical) or days to maturity, ascending or descending.
 */
export function sortPlants(
  plants: PlantWithDays[],
  sortBy: PlantLibrarySort,
): PlantWithDays[] {
  const sorted = [...plants];
  
  switch (sortBy) {
    case 'name-asc':
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'name-desc':
      sorted.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case 'days-asc':
      sorted.sort((a, b) => {
        // Null days go to end
        if (a.daysToMaturityMin === null && b.daysToMaturityMin === null) return 0;
        if (a.daysToMaturityMin === null) return 1;
        if (b.daysToMaturityMin === null) return -1;
        return a.daysToMaturityMin - b.daysToMaturityMin;
      });
      break;
    case 'days-desc':
      sorted.sort((a, b) => {
        // Null days go to end
        if (a.daysToMaturityMin === null && b.daysToMaturityMin === null) return 0;
        if (a.daysToMaturityMin === null) return 1;
        if (b.daysToMaturityMin === null) return -1;
        return b.daysToMaturityMin - a.daysToMaturityMin;
      });
      break;
  }
  
  return sorted;
}
