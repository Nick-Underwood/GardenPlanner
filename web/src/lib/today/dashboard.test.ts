import { describe, expect, it } from 'vitest';
import { classifyQueue, getFocusMessage, quickTaskFromCare, overdueCardClass, isEmptyQueueActionsHidden } from './dashboard.js';
import type { CareSchedule, Task } from '$lib/types.js';

describe('today dashboard helpers', () => {
  it('classifies queue by overdue/today/upcoming buckets', () => {
    const tasks: Task[] = [
      { id: 1, title: 'overdue', category: 'other', dueDate: '2026-04-01', done: false, doneDate: null, doneNotes: '', recurrenceRule: '', priority: 2, sourceType: 'manual', sourceRef: '', sourceContextJson: '{}', notes: '', gardenId: 1, plantingId: null, userId: 1 },
      { id: 2, title: 'today', category: 'other', dueDate: '2026-04-05', done: false, doneDate: null, doneNotes: '', recurrenceRule: '', priority: 1, sourceType: 'manual', sourceRef: '', sourceContextJson: '{}', notes: '', gardenId: 1, plantingId: null, userId: 1 },
      { id: 3, title: 'upcoming', category: 'other', dueDate: '2026-04-07', done: false, doneDate: null, doneNotes: '', recurrenceRule: '', priority: 3, sourceType: 'manual', sourceRef: '', sourceContextJson: '{}', notes: '', gardenId: 1, plantingId: null, userId: 1 },
    ];

    const result = classifyQueue(tasks, '2026-04-05', '2026-04-12');

    expect(result.overdueTasks).toHaveLength(1);
    expect(result.todayTasks).toHaveLength(1);
    expect(result.upcomingTasks).toHaveLength(1);
    expect(result.topQueue.map((t) => t.id)).toEqual([1, 2, 3]);
  });

  it('returns empty buckets and sorted empty topQueue when no tasks match', () => {
    const result = classifyQueue([], '2026-04-05', '2026-04-12');

    expect(result.overdueTasks).toHaveLength(0);
    expect(result.todayTasks).toHaveLength(0);
    expect(result.upcomingTasks).toHaveLength(0);
    expect(result.topQueue).toHaveLength(0);
  });

  it('hides queue action links when empty queue has no overdue items', () => {
    expect(isEmptyQueueActionsHidden(true, 0)).toBe(true);
    expect(isEmptyQueueActionsHidden(false, 0)).toBe(true);
    expect(isEmptyQueueActionsHidden(false, 1)).toBe(false);
  });

  it('generates care-driven quick task metadata', () => {
    const entry: CareSchedule = {
      id: 41,
      plantTemplateId: 8,
      userId: null,
      month: 4,
      careType: 'prune',
      title: 'Prune lower leaves',
      instructions: 'Remove damaged lower leaves.',
      detailedSteps: [],
      sourceName: '',
      sourceUrl: '',
      regionNotes: '',
      plant: null,
    };

    const quick = quickTaskFromCare(entry, '2026-04-05', 4);

    expect(quick.draft).toMatchObject({
      title: 'Prune lower leaves',
      category: 'prune',
      dueDate: '2026-04-05',
      priority: 1,
    });
    expect(quick.source.sourceType).toBe('care');
    expect(getFocusMessage(0, 0, 2, 'April')).toContain('April care');
  });

  it('applies alert class when overdue count is positive', () => {
    expect(overdueCardClass(0)).toBe('metric-card metric-link');
    expect(overdueCardClass(1)).toBe('metric-card metric-link metric-card-danger');
    expect(overdueCardClass(3)).toBe('metric-card metric-link metric-card-danger');
  });
});
