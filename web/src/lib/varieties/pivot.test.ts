import { describe, expect, it } from 'vitest';
import {
  buildVarietyPivotRows,
  calculateDepletionRisk,
  sortPlants,
  type PlantLibrarySort,
  type PlantWithDays,
} from './pivot.js';
import type { Planting, SeedListing, Variety } from '$lib/types.js';

const sampleVariety: Variety = {
  id: 11,
  userId: 1,
  plantTemplateId: 3,
  name: 'Brandywine',
  slug: 'brandywine',
  synonymsJson: '[]',
  daysToMaturityMin: 80,
  daysToMaturityMax: 95,
  diseaseResistanceJson: '[]',
  flavorTagsJson: '[]',
  storageLifeDays: null,
  germinationMinDays: null,
  germinationMaxDays: null,
  seedDepthIn: null,
  rowSpacingIn: null,
  plantSpacingIn: null,
  heatToleranceC: null,
  frostToleranceC: null,
  sourceName: '',
  sourceUrl: '',
  sourceConfidence: 'medium',
  notes: '',
  createdAt: '2026-05-20T00:00:00.000Z',
  updatedAt: '2026-05-20T00:00:00.000Z',
};

const createPlant = (overrides: Partial<Variety> = {}): Variety => ({
  ...sampleVariety,
  ...overrides,
});

// Helper to create a complete PlantWithDays object for testing sortPlants
const createPlantWithDays = (overrides: Partial<PlantWithDays> = {}): PlantWithDays => ({
  id: 1,
  name: 'Test Plant',
  emoji: '🌱',
  cropFamily: 'fruiting',
  isPerennial: false,
  cultivar: '',
  usdaZones: [],
  sourceConfidence: 'medium',
  daysToMaturityMin: 70,
  daysToMaturityMax: 80,
  category: 'vegetable',
  sun: 'full',
  water: 'moderate',
  spacingIn: 12,
  rowSpacingIn: 18,
  spread: { seedling: 4, midlife: 8, mature: 12 },
  indoorWeeksBefore: null,
  transplantOffset: 0,
  frostToleranceC: null,
  heatToleranceC: null,
  storageLifeDays: null,
  sourceName: '',
  sourceUrl: '',
  sourceLastVerified: '',
  diseaseNotes: '',
  description: '',
  careNotes: '',
  careInstructionsText: '',
  careSteps: [],
  careVideoUrl: '',
  careNotesByMonth: {},
  companionPlants: [],
  antagonistPlants: [],
  tags: [],
  userId: null,
  slug: 'test-plant',
  plantType: 'annual',
  genusName: '',
  speciesName: '',
  scientificName: '',
  createdAt: '',
  updatedAt: '',
  // Additional fields from PlantTemplate for full compatibility
  successionIntervalDays: null,
  ...overrides,
});

describe('variety pivot calculations', () => {
  it('classifies high and watch depletion risk', () => {
    expect(calculateDepletionRisk(2, 0)).toBe('high');
    expect(calculateDepletionRisk(3, 1)).toBe('watch');
    expect(calculateDepletionRisk(1, 2)).toBe('normal');
  });

  it('builds pivot row from listings and active plantings', () => {
    const listings: SeedListing[] = [{
      id: 1,
      userId: 1,
      plantTemplateId: 3,
      varietyId: 11,
      seedVendorId: 1,
      varietyName: 'Brandywine',
      sku: '',
      url: '',
      priceUsd: null,
      packetSize: '25 seeds',
      isOrganic: false,
      isHeirloom: true,
      daysToMaturity: null,
      notes: '',
      createdAt: '',
      updatedAt: '',
      plant: null,
      vendor: null,
    }];

    const plantings: Planting[] = [{
      id: 3,
      gardenId: 2,
      cellId: null,
      plantTemplateId: 3,
      varietyId: 11,
      userId: 1,
      seasonYear: 2026,
      seasonType: 'summer',
      status: 'growing',
      plantedDate: null,
      expectedHarvestStart: null,
      expectedHarvestEnd: null,
      actualHarvestStart: null,
      actualHarvestEnd: null,
      quantity: 6,
      notes: '',
      plant: null,
    }];

    const rows = buildVarietyPivotRows([sampleVariety], listings, plantings);
    expect(rows[0].listingCount).toBe(1);
    expect(rows[0].activePlantings).toBe(1);
    expect(rows[0].risk).toBe('normal');
  });
});

describe('sortPlants', () => {
  const testPlants = [
    createPlantWithDays({ id: 1, name: 'Carrot', daysToMaturityMin: 70 }),
    createPlantWithDays({ id: 2, name: 'Apple', daysToMaturityMin: 120 }),
    createPlantWithDays({ id: 3, name: 'Banana', daysToMaturityMin: null }),
    createPlantWithDays({ id: 4, name: 'Date', daysToMaturityMin: 60 }),
    createPlantWithDays({ id: 5, name: 'Eggplant', daysToMaturityMin: 80 }),
  ];

  it('sorts alphabetically ascending by default', () => {
    const sorted = sortPlants(testPlants, 'name-asc');
    expect(sorted.map(p => p.name)).toEqual(['Apple', 'Banana', 'Carrot', 'Date', 'Eggplant']);
  });

  it('sorts alphabetically descending', () => {
    const sorted = sortPlants(testPlants, 'name-desc');
    expect(sorted.map(p => p.name)).toEqual(['Eggplant', 'Date', 'Carrot', 'Banana', 'Apple']);
  });

  it('sorts by days to maturity ascending (nulls last)', () => {
    const sorted = sortPlants(testPlants, 'days-asc');
    // Date (60), Carrot (70), Eggplant (80), Apple (120), Banana (null)
    expect(sorted.map(p => p.name)).toEqual(['Date', 'Carrot', 'Eggplant', 'Apple', 'Banana']);
  });

  it('sorts by days to maturity descending (nulls last)', () => {
    const sorted = sortPlants(testPlants, 'days-desc');
    // Apple (120), Eggplant (80), Carrot (70), Date (60), Banana (null)
    expect(sorted.map(p => p.name)).toEqual(['Apple', 'Eggplant', 'Carrot', 'Date', 'Banana']);
  });

  it('does not mutate the original array', () => {
    const original = [...testPlants];
    sortPlants(testPlants, 'name-asc');
    expect(testPlants).toEqual(original);
  });

  it('handles empty array', () => {
    const sorted = sortPlants([], 'name-asc');
    expect(sorted).toEqual([]);
  });

  it('handles single element array', () => {
    const single = [createPlantWithDays({ id: 99, name: 'Solo', daysToMaturityMin: 50 })];
    const sorted = sortPlants(single, 'days-asc');
    expect(sorted).toEqual(single);
  });

  it('handles all null days to maturity', () => {
    const allNull = [
      createPlantWithDays({ id: 1, name: 'Zucchini', daysToMaturityMin: null }),
      createPlantWithDays({ id: 2, name: 'Apple', daysToMaturityMin: null }),
    ];
    const sorted = sortPlants(allNull, 'days-asc');
    // Should maintain relative order (stable sort)
    expect(sorted.map(p => p.name)).toEqual(['Zucchini', 'Apple']);
  });
});