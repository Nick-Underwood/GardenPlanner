import { describe, expect, it } from 'vitest';
import type { Guide } from '$lib/types.js';
import { buildGuideTaskPlan, toDateWithOffset } from './templateConversion.js';

const sampleGuide: Guide = {
  id: 55,
  userId: 1,
  slug: 'tomato-pruning',
  title: 'Tomato Pruning',
  summary: 'Keep canopy open and airflow high.',
  category: 'vegetables',
  heroEmoji: '🍅',
  tags: ['tomato'],
  relatedPlantSlugs: ['tomato'],
  contentMarkdown: [
    '# Tomato Pruning',
    '- Sanitize pruners',
    '- Remove lower leaves',
    '- Trim suckers below first flower cluster',
    '- Dispose infected material',
  ].join('\n'),
  sourceName: '',
  sourceUrl: '',
  isFeatured: false,
  createdAt: '2026-04-01T00:00:00.000Z',
  updatedAt: '2026-04-01T00:00:00.000Z',
};

describe('guide template conversion', () => {
  it('builds a multi-step plan from checklist markdown', () => {
    const plan = buildGuideTaskPlan(sampleGuide, 'standard');

    expect(plan.length).toBeGreaterThanOrEqual(4);
    expect(plan[0]?.title).toContain('Review guide');
    expect(plan.some((task) => task.title.includes('Remove lower leaves'))).toBe(true);
    expect(plan[plan.length - 1]?.title).toContain('Verify results');
  });

  it('produces deterministic date offsets', () => {
    expect(toDateWithOffset('2026-04-27', 0)).toBe('2026-04-27');
    expect(toDateWithOffset('2026-04-27', 3)).toBe('2026-04-30');
  });
});
