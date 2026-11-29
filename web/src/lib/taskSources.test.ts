import { describe, expect, it } from 'vitest';
import { getTaskSourceLink, parseTaskSourceContext } from './taskSources.js';
import type { Task } from '$lib/types.js';

function buildTask(overrides: Partial<Task>): Task {
  return {
    id: 1,
    gardenId: 1,
    plantingId: null,
    userId: 1,
    category: 'other',
    title: 'Example',
    dueDate: null,
    done: false,
    doneDate: null,
    doneNotes: '',
    recurrenceRule: '',
    priority: 2,
    sourceType: 'manual',
    sourceRef: '',
    sourceContextJson: '{}',
    notes: '',
    ...overrides,
  };
}

describe('task source helpers', () => {
  it('parses care metadata into a care deep link', () => {
    const task = buildTask({
      sourceType: 'care',
      sourceContextJson: JSON.stringify({ month: 4, plantTemplateId: 8 }),
    });

    expect(parseTaskSourceContext(task)).toMatchObject({ month: 4, plantTemplateId: 8 });
    expect(getTaskSourceLink(task)).toEqual({
      href: '/care?month=4&plantTemplateId=8',
      label: 'Open care record',
    });
  });

  it('builds guide and calendar deep links from source metadata', () => {
    const guideTask = buildTask({
      sourceType: 'guide',
      sourceContextJson: JSON.stringify({ slug: 'growing-garlic-well' }),
    });
    expect(getTaskSourceLink(guideTask)?.href).toBe('/guides?slug=growing-garlic-well');

    const calendarTask = buildTask({
      sourceType: 'calendar',
      sourceContextJson: JSON.stringify({ slug: 'tomato', year: 2026, event: 'transplant' }),
    });
    expect(getTaskSourceLink(calendarTask)).toEqual({
      href: '/calendar?plant=tomato&year=2026&event=transplant',
      label: 'Open planner context',
    });
  });
});