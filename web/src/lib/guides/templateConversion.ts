import type { Guide, Task, TaskCategory } from '$lib/types.js';

export type GuideTemplateMode = 'quick' | 'standard' | 'deep';

export interface GuideTaskDraft {
  title: string;
  notes: string;
  dueOffsetDays: number;
  category: TaskCategory;
  priority: Task['priority'];
}

function parseMarkdownChecklist(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^([-*]|\d+\.)\s+/.test(line))
    .map((line) => line.replace(/^([-*]|\d+\.)\s+/, '').trim())
    .filter(Boolean);
}

function summarizeGuide(guide: Guide) {
  const summary = guide.summary.trim();
  return summary.length > 0 ? summary : 'Follow the guide instructions and record outcomes.';
}

function checklistLimit(mode: GuideTemplateMode) {
  if (mode === 'quick') return 2;
  if (mode === 'standard') return 4;
  return 6;
}

export function buildGuideTaskPlan(guide: Guide, mode: GuideTemplateMode): GuideTaskDraft[] {
  const checklist = parseMarkdownChecklist(guide.contentMarkdown).slice(0, checklistLimit(mode));
  const base: GuideTaskDraft[] = [
    {
      title: `Review guide: ${guide.title}`,
      notes: summarizeGuide(guide),
      dueOffsetDays: 0,
      category: 'other',
      priority: 2,
    },
  ];

  if (checklist.length === 0) {
    base.push({
      title: `Execute ${guide.title}`,
      notes: 'Complete the core actions described in the guide.',
      dueOffsetDays: mode === 'quick' ? 0 : 1,
      category: 'other',
      priority: 2,
    });
  } else {
    checklist.forEach((step, index) => {
      base.push({
        title: `${guide.title}: ${step}`,
        notes: `Template step ${index + 1} generated from guide checklist.`,
        dueOffsetDays: Math.min(index + (mode === 'quick' ? 0 : 1), 14),
        category: 'other',
        priority: index === 0 ? 1 : 2,
      });
    });
  }

  if (mode !== 'quick') {
    base.push({
      title: `Verify results: ${guide.title}`,
      notes: 'Capture outcomes, observations, and adjustments after execution.',
      dueOffsetDays: mode === 'standard' ? 5 : 7,
      category: 'other',
      priority: 2,
    });
  }

  if (mode === 'deep') {
    base.push({
      title: `Create repeatable SOP from ${guide.title}`,
      notes: 'Document final improvements and convert to a recurring operational playbook.',
      dueOffsetDays: 10,
      category: 'build',
      priority: 3,
    });
  }

  return base;
}

export function toDateWithOffset(baseDate: string, offsetDays: number) {
  const dt = new Date(`${baseDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}
