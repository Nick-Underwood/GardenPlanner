<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import WidgetPeekModal from '$lib/components/WidgetPeekModal.svelte';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import { toUiState } from '$lib/uiState.js';
  import type { Task, CareSchedule, DailyForecast, Recommendation } from '$lib/types.js';

  let tasks: Task[] = [];
  let care: CareSchedule[] = [];
  let weather: DailyForecast[] = [];
  let recommendations: Recommendation[] = [];
  let loading = false;
  let snoozedItems = new Set<string>();
  let actionTaskId: number | null = null;
  let peekTask: Task | null = null;

  $: gardenId = $settingsStore.activeGardenId;
  $: items = buildInboxItems(tasks, care, weather, recommendations, snoozedItems);
  $: pageState = toUiState(loading, '', items.length);

  type InboxItem = 
    | { type: 'task'; id: number; task: Task; priority: 'critical' | 'high' | 'normal' }
    | { type: 'care'; id: number; care: CareSchedule; priority: 'high' | 'normal' }
    | { type: 'weather'; date: string; weather: DailyForecast; priority: 'high' }
    | { type: 'recommendation'; id: string; rec: Recommendation; priority: 'normal' };

  function buildInboxItems(
    t: Task[],
    c: CareSchedule[],
    w: DailyForecast[],
    r: Recommendation[],
    snoozed: Set<string>
  ): InboxItem[] {
    const items: InboxItem[] = [];

    const today = new Date().toISOString().slice(0, 10);

    // Overdue tasks = critical
    t.filter((task) => !task.done && task.dueDate && task.dueDate < today && !snoozed.has(`task-${task.id}`)).forEach((task) => {
      items.push({ type: 'task', id: task.id, task, priority: 'critical' });
    });

    // Today's tasks = high
    t.filter((task) => !task.done && task.dueDate === today && !snoozed.has(`task-${task.id}`)).forEach((task) => {
      items.push({ type: 'task', id: task.id, task, priority: 'high' });
    });

    // Care items = high
    c.filter((item) => !snoozed.has(`care-${item.id}`)).forEach((item) => {
      items.push({ type: 'care', id: item.id, care: item, priority: 'high' });
    });

    // Frost risk days = high
    w.filter((day) => day.frostRisk !== 'none' && !snoozed.has(`weather-${day.date}`)).forEach((day) => {
      items.push({ type: 'weather', date: day.date, weather: day, priority: 'high' });
    });

    // Recommendations = normal
    r.filter((item) => !snoozed.has(`rec-${item.id}`)).forEach((item) => {
      items.push({ type: 'recommendation', id: item.id, rec: item, priority: 'normal' });
    });

    // Future tasks = normal
    t.filter((task) => !task.done && task.dueDate && task.dueDate > today && !snoozed.has(`task-${task.id}`)).forEach((task) => {
      items.push({ type: 'task', id: task.id, task, priority: 'normal' });
    });

    return items.sort((a, b) => {
      const priorityMap = { critical: 0, high: 1, normal: 2 };
      const ap = priorityMap[a.priority];
      const bp = priorityMap[b.priority];
      if (ap !== bp) return ap - bp;

      // Tiebreak by date
      if (a.type === 'task' && b.type === 'task') {
        return (a.task.dueDate ?? '9999-12-31').localeCompare(b.task.dueDate ?? '9999-12-31');
      }
      if (a.type === 'weather' && b.type === 'weather') {
        return a.date.localeCompare(b.date);
      }

      return 0;
    });
  }

  onMount(async () => {
    if (!gardenId) return;
    loading = true;
    try {
      const [t, c, w, r] = await Promise.all([
        api.tasks.list({ gardenId, done: false }),
        api.care.list({ thisMonth: true }),
        api.weather.forecast(gardenId).then((res) => res.daily),
        api.recommendations.today(gardenId).catch(() => []),
      ]);
      tasks = t;
      care = c;
      weather = w;
      recommendations = r;
    } catch (error: unknown) {
      toast(`Failed to load inbox: ${(error as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  });

  async function completeTask(task: Task) {
    actionTaskId = task.id;
    try {
      await api.tasks.update(task.id, { done: true });
      tasks = tasks.filter((t) => t.id !== task.id);
      toast('Task completed', 'success');
    } catch (error: unknown) {
      toast(`Failed: ${(error as Error).message}`, 'error');
    } finally {
      actionTaskId = null;
    }
  }

  function snoozeItem(key: string) {
    snoozedItems.add(key);
    snoozedItems = snoozedItems;
    toast('Snoozed from inbox', 'info');
  }

  function priorityColor(priority: string): string {
    if (priority === 'critical') return 'rgba(172,94,85,0.15)';
    if (priority === 'high') return 'rgba(157,181,163,0.15)';
    return 'transparent';
  }

  function priorityLabel(priority: string): string {
    if (priority === 'critical') return 'Overdue';
    if (priority === 'high') return 'Due today';
    return 'Upcoming';
  }
</script>

<div class="page-header">
  <h1>Unified Inbox</h1>
  <span class="inbox-count">{items.length} items</span>
</div>

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  {#if pageState.empty}
    <UiStatePanel kind="empty" title="Inbox clear" message="No overdue tasks, care items, weather alerts, or recommendations right now. Great work!" />
  {:else if pageState.loading}
    <UiStatePanel kind="loading" title="Loading inbox" message="Gathering tasks, care, weather, and recommendations." />
  {:else}
    <div class="inbox-list">
      {#each items as item (item.type + '-' + (item.type === 'task' ? item.id : item.type === 'weather' ? item.date : item.type === 'care' ? item.id : item.id))}
        {#if item.type === 'task'}
          <div class="inbox-item" style="background:{priorityColor(item.priority)}">
            <div class="item-badge" class:badge-critical={item.priority === 'critical'} class:badge-high={item.priority === 'high'}>
              {priorityLabel(item.priority)}
            </div>
            <div class="item-content">
              <strong>{item.task.title}</strong>
              <p>{item.task.plant ? `${item.task.plant.emoji} ${item.task.plant.name} · ${item.task.category}` : item.task.category}</p>
              {#if item.task.dueDate}
                <small>{item.task.dueDate}</small>
              {/if}
            </div>
            <div class="item-actions">
              <button class="text-action" on:click={() => peekTask = item.task}>Peek</button>
              <button class="text-action" on:click={() => snoozeItem(`task-${item.task.id}`)}>Snooze</button>
              <button class="btn btn-primary btn-sm" on:click={() => completeTask(item.task)} disabled={actionTaskId === item.task.id}>
                {actionTaskId === item.task.id ? 'Working…' : 'Done'}
              </button>
            </div>
          </div>

        {:else if item.type === 'care'}
          <div class="inbox-item" style="background:{priorityColor(item.priority)}">
            <div class="item-badge badge-high">Seasonal care</div>
            <div class="item-content">
              <strong>{item.care.title}</strong>
              <p>{item.care.plant ? `${item.care.plant.emoji} ${item.care.plant.name}` : 'General care'} · {item.care.month ? ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][item.care.month] : 'Year-round'}</p>
              <small>{item.care.instructions}</small>
            </div>
            <div class="item-actions">
              <button class="text-action" on:click={() => snoozeItem(`care-${item.care.id}`)}>Snooze</button>
              <a href="/care" class="text-action">Open care</a>
            </div>
          </div>

        {:else if item.type === 'weather'}
          <div class="inbox-item" style="background:{priorityColor(item.priority)}">
            <div class="item-badge badge-high">Weather alert</div>
            <div class="item-content">
              <strong>{item.weather.date}</strong>
              <p>Frost risk: {item.weather.frostRisk} · {item.weather.minTempC.toFixed(0)}°C to {item.weather.maxTempC.toFixed(0)}°C</p>
              <small>{item.weather.precipitationMm.toFixed(1)}mm precipitation</small>
            </div>
            <div class="item-actions">
              <button class="text-action" on:click={() => snoozeItem(`weather-${item.date}`)}>Dismiss</button>
              <a href="/calendar" class="text-action">View planner</a>
            </div>
          </div>

        {:else if item.type === 'recommendation'}
          <div class="inbox-item">
            <div class="item-badge">Suggestion</div>
            <div class="item-content">
              <strong>{item.rec.title}</strong>
              <p>{item.rec.reason}</p>
              <small>Confidence: {item.rec.confidence}</small>
            </div>
            <div class="item-actions">
              <button class="text-action" on:click={() => snoozeItem(`rec-${item.rec.id}`)}>Dismiss</button>
              <a href={item.rec.actionHref} class="text-action">Act</a>
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/if}
</div>

{#if peekTask}
  <WidgetPeekModal
    open={Boolean(peekTask)}
    title={peekTask.title}
    subtitle="Inbox quick view"
    on:close={() => (peekTask = null)}
  >
    <div class="peek-line"><strong>Status</strong><span>{peekTask.done ? 'Done' : 'Pending'}</span></div>
    <div class="peek-line"><strong>Category</strong><span>{peekTask.category}</span></div>
    <div class="peek-line"><strong>Due</strong><span>{peekTask.dueDate ?? 'No due date'}</span></div>
    {#if peekTask.notes}
      <div class="peek-notes">
        <strong>Notes</strong>
        <p>{peekTask.notes}</p>
      </div>
    {/if}
    <div slot="footer">
      <button class="btn btn-ghost btn-sm" on:click={() => (peekTask = null)}>Close</button>
      <button class="btn btn-primary btn-sm" on:click={() => { if (peekTask) completeTask(peekTask); }} disabled={actionTaskId === peekTask.id}>
        {actionTaskId === peekTask.id ? 'Working…' : 'Complete'}
      </button>
    </div>
  </WidgetPeekModal>
{/if}

<style>
  .inbox-count {
    font-size: 12px;
    color: var(--text-soft);
    background: rgba(157, 181, 163, 0.1);
    padding: 3px 10px;
    border-radius: 12px;
  }

  .inbox-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .inbox-item {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 16px;
    border: 1px solid var(--border);
    transition: all var(--transition);
  }

  .inbox-item:hover {
    border-color: var(--border-strong);
    box-shadow: var(--shadow-sm);
  }

  .item-badge {
    flex-shrink: 0;
    padding: 4px 10px;
    border-radius: 12px;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    background: rgba(255, 255, 255, 0.4);
    color: var(--text-soft);
    white-space: nowrap;
  }

  .item-badge.badge-critical {
    background: rgba(172, 94, 85, 0.2);
    color: #8e473f;
  }

  .item-badge.badge-high {
    background: rgba(111, 145, 123, 0.2);
    color: var(--moss);
  }

  .item-content {
    flex: 1;
  }

  .item-content strong {
    display: block;
    margin-bottom: 4px;
  }

  .item-content p {
    font-size: 12.5px;
    color: var(--text-soft);
    margin-bottom: 4px;
  }

  .item-content small {
    display: block;
    font-size: 11px;
    color: var(--text-soft);
  }

  .item-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  :global(.inbox-item .text-action) {
    white-space: nowrap;
  }
</style>
