import { describe, expect, it } from 'vitest';
import {
  buildPlantDecisionCards,
  buildPlantGuideMatrix,
  buildPlantGuideTimeline,
  nextDecisionIndex,
} from './primitives.js';
import type { PlantTemplate } from '$lib/types.js';

const samplePlant: PlantTemplate = {
  id: 1,
  userId: null,
  name: 'Test Tomato',
  slug: 'test-tomato',
  emoji: '🍅',
  category: 'vegetable',
  cropFamily: 'fruiting',
  plantType: 'annual', genusName: 'Solanum', speciesName: 'lycopersicum', scientificName: 'Solanum lycopersicum',
  sun: 'full',
  water: 'moderate',
  usdaZones: [4, 5, 6],
  isPerennial: false,
  spacingIn: 18,
  rowSpacingIn: 30,
  spread: { seedling: 4, midlife: 10, mature: 16 },
  daysToMaturityMin: 70,
  daysToMaturityMax: 85,
  indoorWeeksBefore: 6,
  transplantOffset: 1,
  companionPlants: [],
  antagonistPlants: [],
  description: 'Sample plant',
  cultivar: '',
  successionIntervalDays: null,
  frostToleranceC: -1,
  heatToleranceC: 35,
  storageLifeDays: null,
  sourceName: '',
  sourceUrl: '',
  sourceConfidence: 'medium',
  sourceLastVerified: '',
  diseaseNotes: '',
  careNotes: '',
  careInstructionsText: '',
  careSteps: [],
  careVideoUrl: '',
  careNotesByMonth: {},
  tags: [],
  createdAt: '2026-05-20T00:00:00.000Z',
  updatedAt: '2026-05-20T00:00:00.000Z',
};

describe('guide primitives', () => {
  it('builds timeline entries from planting windows', () => {
    const timeline = buildPlantGuideTimeline(samplePlant);
    expect(timeline.length).toBeGreaterThanOrEqual(3);
    expect(timeline.some((item) => item.id === 'indoor-start')).toBe(true);
    expect(timeline.some((item) => item.id === 'harvest-window')).toBe(true);
  });

  it('builds matrix and decision cards for plant detail rendering', () => {
    const matrix = buildPlantGuideMatrix(samplePlant);
    const cards = buildPlantDecisionCards(samplePlant);
    expect(matrix.length).toBeGreaterThan(3);
    expect(cards.length).toBe(3);
    expect(cards[0].title.length).toBeGreaterThan(0);
  });

  it('computes keyboard navigation index for decision cards', () => {
    expect(nextDecisionIndex(0, 'ArrowRight', 3)).toBe(1);
    expect(nextDecisionIndex(0, 'ArrowLeft', 3)).toBe(2);
    expect(nextDecisionIndex(1, 'Home', 3)).toBe(0);
    expect(nextDecisionIndex(1, 'End', 3)).toBe(2);
  });
});
