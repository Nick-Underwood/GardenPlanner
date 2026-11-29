import { api } from '$lib/api.js';
import { isFeatureEnabled } from '$lib/featureFlags.js';
import type { CareSchedule, DailyForecast, Garden, Guide, Recommendation, Task, TaskCategory, TrendInsight } from '$lib/types.js';

export interface QuickTaskDraft {
  title: string;
  category: TaskCategory;
  dueDate: string;
  priority: Task['priority'];
  recurrenceRule: string;
  notes: string;
}

export interface QuickTaskSource {
  sourceType: Task['sourceType'];
  sourceRef: string;
  sourceContextJson: string;
}

export interface TodayDashboardData {
  pendingTasks: Task[];
  monthlyCare: CareSchedule[];
  featuredGuides: Guide[];
  garden: Garden;
  weather: DailyForecast[];
  recommendations: Recommendation[];
  trendInsights: TrendInsight[];
}

export interface DashboardScope {
  parcelId?: number | null;
  zoneId?: number | null;
}

export async function loadTodayDashboard(
  activeGardenId: number,
  scope?: DashboardScope,
): Promise<TodayDashboardData> {
  const [tasks, care, guides, gardenRecord] = await Promise.all([
    api.tasks.list({
      gardenId: activeGardenId,
      done: false,
      ...(scope?.parcelId != null ? { parcelId: scope.parcelId } : {}),
      ...(scope?.zoneId != null ? { zoneId: scope.zoneId } : {}),
    }),
    api.care.list({ thisMonth: true }),
    api.guides.list({ featured: true }),
    api.gardens.get(activeGardenId),
  ]);

  const weather = isFeatureEnabled('planner.weatherPrompts')
    ? (await api.weather.forecast(activeGardenId)).daily
    : [];

  // ADR-0004 H4 property-scale intelligence: scope signals to a parcel/zone.
  const recommendations = isFeatureEnabled('planner.recommendations')
    ? await api.recommendations.today(activeGardenId, scope)
    : [];

  const trendInsights = isFeatureEnabled('planner.trendInsights')
    ? await api.insights.trends(activeGardenId)
    : [];

  return {
    pendingTasks: tasks,
    monthlyCare: care,
    featuredGuides: guides.slice(0, 3),
    garden: gardenRecord,
    weather,
    recommendations,
    trendInsights,
  };
}

export function sortTasks(left: Task, right: Task) {
  const dueCompare = (left.dueDate ?? '9999-12-31').localeCompare(right.dueDate ?? '9999-12-31');
  if (dueCompare !== 0) return dueCompare;
  return left.priority - right.priority;
}

export function classifyQueue(pendingTasks: Task[], todayKey: string, nextWeekKey: string) {
  const overdueTasks = pendingTasks
    .filter((task) => Boolean(task.dueDate) && task.dueDate! < todayKey)
    .sort(sortTasks);

  const todayTasks = pendingTasks
    .filter((task) => task.dueDate === todayKey)
    .sort(sortTasks);

  const upcomingTasks = pendingTasks
    .filter((task) => Boolean(task.dueDate) && task.dueDate! > todayKey && task.dueDate! <= nextWeekKey)
    .sort(sortTasks);

  return {
    overdueTasks,
    todayTasks,
    upcomingTasks,
    topQueue: [...overdueTasks, ...todayTasks, ...upcomingTasks].slice(0, 6),
  };
}

export function getFocusMessage(overdueCount: number, todayCount: number, careCount: number, monthLabel: string) {
  if (overdueCount > 0) return `Clear ${overdueCount} overdue item${overdueCount === 1 ? '' : 's'} first to get back ahead.`;
  if (todayCount > 0) return `${todayCount} task${todayCount === 1 ? '' : 's'} need attention today.`;
  if (careCount > 0) return `${monthLabel} care is in good shape. Knock out a few seasonal maintenance jobs next.`;
  return 'No urgent work is queued. Use the time to plan, document, or improve the map.';
}

export function taskCategoryFromCare(entry: CareSchedule): TaskCategory {
  switch (entry.careType) {
    case 'prune':
      return 'prune';
    case 'fertilize':
      return 'fertilize';
    case 'spray':
      return 'spray';
    default:
      return 'other';
  }
}

export function careHref(entry: CareSchedule) {
  const params = new URLSearchParams({ month: String(entry.month) });
  if (entry.plantTemplateId) {
    params.set('plantTemplateId', String(entry.plantTemplateId));
  }
  return `/care?${params.toString()}`;
}

export function quickTaskFromCare(entry: CareSchedule, todayKey: string, currentMonth: number): { draft: QuickTaskDraft; source: QuickTaskSource } {
  return {
    draft: {
      title: entry.title,
      category: taskCategoryFromCare(entry),
      dueDate: todayKey,
      priority: entry.month === currentMonth ? 1 : 2,
      recurrenceRule: '',
      notes: entry.instructions,
    },
    source: {
      sourceType: 'care',
      sourceRef: String(entry.id),
      sourceContextJson: JSON.stringify({
        month: entry.month,
        careType: entry.careType,
        plantTemplateId: entry.plantTemplateId,
        title: entry.title,
      }),
    },
  };
}

export async function createTaskFromGuide(gardenId: number, guide: Guide, dueDate: string) {
  return api.tasks.create({
    gardenId,
    title: guide.title,
    category: 'other',
    dueDate,
    priority: 2,
    notes: guide.summary,
    sourceType: 'guide',
    sourceRef: String(guide.id),
    sourceContextJson: JSON.stringify({ slug: guide.slug, title: guide.title }),
  });
}

export async function createQuickTask(gardenId: number, draft: QuickTaskDraft, source: QuickTaskSource) {
  return api.tasks.create({
    gardenId,
    title: draft.title.trim(),
    category: draft.category,
    dueDate: draft.dueDate || null,
    priority: draft.priority,
    recurrenceRule: draft.recurrenceRule,
    notes: draft.notes.trim(),
    sourceType: source.sourceType,
    sourceRef: source.sourceRef,
    sourceContextJson: source.sourceContextJson,
  });
}

export async function completeTask(task: Task) {
  await api.tasks.update(task.id, { done: true });
}

export async function deferTask(task: Task) {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + 1);
  const dueDate = nextDate.toISOString().slice(0, 10);
  return api.tasks.update(task.id, { dueDate });
}

export async function completeOverdueBatch(overdueTasks: Task[]) {
  await Promise.all(overdueTasks.map((task) => api.tasks.update(task.id, { done: true })));
}

export async function deferOverdueBatch(overdueTasks: Task[]) {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + 1);
  const dueDate = nextDate.toISOString().slice(0, 10);
  return Promise.all(overdueTasks.map((task) => api.tasks.update(task.id, { dueDate })));
}

export function overdueCardClass(overdueCount: number): string {
  return overdueCount > 0 ? 'metric-card metric-link metric-card-danger' : 'metric-card metric-link';
}

export function isEmptyQueueActionsHidden(queueEmpty: boolean, overdueLength: number): boolean {
  return queueEmpty || overdueLength === 0;
}
