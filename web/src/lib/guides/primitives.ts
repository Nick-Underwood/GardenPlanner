import type { PlantTemplate } from '$lib/types.js';

export interface GuideTimelineItem {
  id: string;
  label: string;
  detail: string;
  phase: 'start' | 'grow' | 'harvest';
}

export interface GuideMatrixRow {
  key: string;
  value: string;
}

export interface GuideDecisionCard {
  id: string;
  title: string;
  summary: string;
  recommendation: string;
}

export function nextDecisionIndex(current: number, key: string, total: number): number {
  if (total <= 0) return 0;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % total;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + total) % total;
  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;
  return current;
}

export function buildPlantGuideTimeline(plant: PlantTemplate): GuideTimelineItem[] {
  const items: GuideTimelineItem[] = [];

  if (plant.indoorWeeksBefore && plant.indoorWeeksBefore > 0) {
    items.push({
      id: 'indoor-start',
      label: 'Indoor Start',
      detail: `${plant.indoorWeeksBefore} weeks before last frost`,
      phase: 'start',
    });
  }

  if (plant.transplantOffset !== 0) {
    items.push({
      id: 'transplant-window',
      label: 'Transplant Window',
      detail: `${plant.transplantOffset > 0 ? '+' : ''}${plant.transplantOffset} weeks from last frost`,
      phase: 'grow',
    });
  }

  if (plant.daysToMaturityMin || plant.daysToMaturityMax) {
    items.push({
      id: 'harvest-window',
      label: 'Harvest Window',
      detail: `${plant.daysToMaturityMin ?? '?'}-${plant.daysToMaturityMax ?? '?'} days to maturity`,
      phase: 'harvest',
    });
  }

  if (items.length === 0) {
    items.push({
      id: 'general-window',
      label: 'Care Window',
      detail: 'Follow the care guide and monitor plant response weekly.',
      phase: 'grow',
    });
  }

  return items;
}

export function buildPlantGuideMatrix(plant: PlantTemplate): GuideMatrixRow[] {
  return [
    { key: 'Sun exposure', value: plant.sun },
    { key: 'Water needs', value: plant.water },
    { key: 'Spacing', value: `${plant.spacingIn}" in-row / ${plant.rowSpacingIn}" between rows` },
    { key: 'USDA zones', value: plant.usdaZones.length ? plant.usdaZones.join(', ') : 'Not specified' },
    {
      key: 'Stress limits',
      value: `Frost ${plant.frostToleranceC ?? 'n/a'} C, Heat ${plant.heatToleranceC ?? 'n/a'} C`,
    },
  ];
}

export function buildPlantDecisionCards(plant: PlantTemplate): GuideDecisionCard[] {
  return [
    {
      id: 'placement',
      title: 'Placement fit',
      summary: `Target ${plant.sun} exposure with ${plant.spacingIn}" spacing.`,
      recommendation: 'Choose a bed with consistent light and avoid overcrowding.',
    },
    {
      id: 'watering',
      title: 'Water strategy',
      summary: `${plant.water} moisture profile for ${plant.name}.`,
      recommendation: 'Use deep, even watering and adjust cadence by temperature swings.',
    },
    {
      id: 'season-risk',
      title: 'Season risk check',
      summary: `Maturity ${plant.daysToMaturityMin ?? '?'}-${plant.daysToMaturityMax ?? '?'} days.`,
      recommendation: plant.isPerennial
        ? 'Plan long-term canopy and seasonal pruning tasks.'
        : 'Sequence sowing windows to avoid frost and peak heat stress.',
    },
  ];
}
