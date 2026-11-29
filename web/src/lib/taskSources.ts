import type { Task } from '$lib/types.js';

export interface TaskSourceLink {
  href: string;
  label: string;
}

type TaskSourceContext = {
  month?: number;
  plantTemplateId?: number;
  slug?: string;
  event?: 'indoor' | 'transplant' | 'direct_sow';
  year?: number;
  title?: string;
};

export function parseTaskSourceContext(task: Task): TaskSourceContext {
  try {
    const parsed = JSON.parse(task.sourceContextJson || '{}');
    return typeof parsed === 'object' && parsed !== null ? parsed as TaskSourceContext : {};
  } catch {
    return {};
  }
}

export function getTaskSourceLink(task: Task): TaskSourceLink | null {
  const context = parseTaskSourceContext(task);

  switch (task.sourceType) {
    case 'care': {
      const params = new URLSearchParams();
      if (context.month) params.set('month', String(context.month));
      if (context.plantTemplateId) params.set('plantTemplateId', String(context.plantTemplateId));
      return {
        href: params.size > 0 ? `/care?${params.toString()}` : '/care',
        label: 'Open care record',
      };
    }
    case 'guide': {
      if (context.slug) {
        return { href: `/guides?slug=${encodeURIComponent(context.slug)}`, label: 'Open guide' };
      }
      return { href: '/guides', label: 'Open guide' };
    }
    case 'calendar': {
      const params = new URLSearchParams();
      if (context.slug) params.set('plant', context.slug);
      if (context.year) params.set('year', String(context.year));
      if (context.event) params.set('event', context.event);
      return {
        href: params.size > 0 ? `/calendar?${params.toString()}` : '/calendar',
        label: 'Open planner context',
      };
    }
    default:
      return null;
  }
}