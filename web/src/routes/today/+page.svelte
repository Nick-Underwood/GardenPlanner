<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import { spatialHierarchyStore } from '$lib/stores/spatialHierarchy.js';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import WidgetPeekModal from '$lib/components/WidgetPeekModal.svelte';
  import { getTaskSourceLink } from '$lib/taskSources.js';
  import { toUiState } from '$lib/uiState.js';
  import type { CareSchedule, Garden, Guide, Task, TaskCategory, DailyForecast, Recommendation, TrendInsight } from '$lib/types.js';
  import {
    loadTodayDashboard,
    classifyQueue,
    getFocusMessage,
    quickTaskFromCare,
    createTaskFromGuide,
    createQuickTask as createQuickTaskRequest,
    completeTask as completeTaskRequest,
    deferTask as deferTaskRequest,
    completeOverdueBatch as completeOverdueBatchRequest,
    deferOverdueBatch as deferOverdueBatchRequest,
    careHref,
    overdueCardClass,
    type DashboardScope,
  } from '$lib/today/dashboard.js';

  let loading = false;
  let actionTaskId: number | null = null;
  let queueBatchAction: 'complete' | 'defer' | null = null;
  let peekTask: Task | null = null;
  let creatingTask = false;
  let errorMessage = '';
  let pendingTasks: Task[] = [];
  let monthlyCare: CareSchedule[] = [];
  let featuredGuides: Guide[] = [];
  let garden: Garden | null = null;
  let weather: DailyForecast[] = [];
  let recommendations: Recommendation[] = [];
  let trendInsights: TrendInsight[] = [];
  let lastLoadedGardenId: number | null = null;

  // ADR-0004 H4: optional spatial scope for the operations center.
  let scope: DashboardScope = { parcelId: null, zoneId: null };
  let parcels = get(spatialHierarchyStore).parcels;
  let zones = get(spatialHierarchyStore).zones;
  spatialHierarchyStore.subscribe((h) => {
    parcels = h.parcels;
    zones = h.zones;
  });
  $: scopeZones = scope.parcelId
    ? zones.filter((z) => z.parcelId === scope.parcelId)
    : zones;
  $: scopeLabel = scope.zoneId
    ? zones.find((z) => z.id === scope.zoneId)?.name ?? 'Scoped'
    : scope.parcelId
      ? parcels.find((p) => p.id === scope.parcelId)?.name ?? 'Scoped'
      : null;

  $: queueState = toUiState(loading, errorMessage, topQueue.length);
  $: careState = toUiState(loading, errorMessage, monthlyCare.length);
  $: guideState = toUiState(loading, errorMessage, featuredGuides.length);
  $: weatherState = toUiState(loading, errorMessage, weather.length);
  $: insightsState = toUiState(loading, errorMessage, trendInsights.length);
  $: peekTaskSourceLink = peekTask ? getTaskSourceLink(peekTask) : null;

  let quickTask = {
    title: '',
    category: 'other' as TaskCategory,
    dueDate: '',
    priority: 2 as Task['priority'],
    recurrenceRule: '',
    notes: '',
  };
  let quickTaskSourceType: Task['sourceType'] = 'manual';
  let quickTaskSourceRef = '';
  let quickTaskSourceContextJson = '{}';

  const taskCategories: Array<{ value: TaskCategory; label: string }> = [
    { value: 'water', label: 'Water' },
    { value: 'fertilize', label: 'Fertilize' },
    { value: 'prune', label: 'Prune' },
    { value: 'harvest', label: 'Harvest' },
    { value: 'spray', label: 'Spray' },
    { value: 'plant', label: 'Plant' },
    { value: 'build', label: 'Build' },
    { value: 'other', label: 'Other' },
  ];

  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const nextWeekKey = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long' }).format(today);
  const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(today);
  let overdueTasks: Task[] = [];
  let todayTasks: Task[] = [];
  let upcomingTasks: Task[] = [];
  let topQueue: Task[] = [];
  let focusMessage = '';

  $: gardenId = $settingsStore.activeGardenId;
  $: if (gardenId) {
    if (gardenId !== lastLoadedGardenId) {
      void spatialHierarchyStore.load(gardenId).catch(() => null);
    }
    loadDashboard(gardenId);
  }

  async function loadDashboard(activeGardenId: number) {
    loading = true;
    errorMessage = '';

    try {
      const data = await loadTodayDashboard(activeGardenId, scope);
      pendingTasks = data.pendingTasks;
      monthlyCare = data.monthlyCare;
      featuredGuides = data.featuredGuides;
      garden = data.garden;
      weather = data.weather;
      recommendations = data.recommendations;
      trendInsights = data.trendInsights;
    } catch (error: unknown) {
      errorMessage = (error as Error).message;
      toast(`Failed to load dashboard: ${(error as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  }

  function priorityLabel(priority: Task['priority']) {
    return priority === 1 ? 'High' : priority === 2 ? 'Normal' : 'Low';
  }

  function careLabel(entry: CareSchedule) {
    const plantName = entry.plant ? `${entry.plant.emoji} ${entry.plant.name}` : 'General garden care';
    return `${plantName} · ${entry.careType}`;
  }

  function useCareAsTask(entry: CareSchedule) {
    const normalized = quickTaskFromCare(entry, todayKey, today.getMonth() + 1);
    quickTask = normalized.draft;
    quickTaskSourceType = normalized.source.sourceType;
    quickTaskSourceRef = normalized.source.sourceRef;
    quickTaskSourceContextJson = normalized.source.sourceContextJson;
    toast('Care entry loaded into quick task', 'info');
  }

  async function useGuideAsTask(guide: Guide) {
    if (!gardenId) return;
    creatingTask = true;
    try {
      const created = await createTaskFromGuide(gardenId, guide, todayKey);
      pendingTasks = [created, ...pendingTasks];
      toast('Guide added to task queue', 'success');
    } catch (error: unknown) {
      toast(`Failed to create task: ${(error as Error).message}`, 'error');
    } finally {
      creatingTask = false;
    }
  }

  async function createQuickTask() {
    if (!gardenId || !quickTask.title.trim()) return;
    creatingTask = true;

    try {
      const created = await createQuickTaskRequest(gardenId, quickTask, {
        sourceType: quickTaskSourceType,
        sourceRef: quickTaskSourceRef,
        sourceContextJson: quickTaskSourceContextJson,
      });

      pendingTasks = [created, ...pendingTasks];
      quickTask = {
        title: '',
        category: 'other',
        dueDate: '',
        priority: 2,
        recurrenceRule: '',
        notes: '',
      };
      quickTaskSourceType = 'manual';
      quickTaskSourceRef = '';
      quickTaskSourceContextJson = '{}';

      toast('Task captured', 'success');
    } catch (error: unknown) {
      toast(`Failed to create task: ${(error as Error).message}`, 'error');
    } finally {
      creatingTask = false;
    }
  }

  async function completeTask(task: Task) {
    actionTaskId = task.id;
    try {
      await completeTaskRequest(task);
      pendingTasks = pendingTasks.filter((entry) => entry.id !== task.id);
      toast('Task completed', 'success');
    } catch (error: unknown) {
      toast(`Failed to complete task: ${(error as Error).message}`, 'error');
    } finally {
      actionTaskId = null;
    }
  }

  async function deferTask(task: Task) {
    actionTaskId = task.id;
    try {
      const updated = await deferTaskRequest(task);
      pendingTasks = pendingTasks.map((entry) => entry.id === task.id ? updated : entry);
      toast('Task deferred to tomorrow', 'success');
    } catch (error: unknown) {
      toast(`Failed to defer task: ${(error as Error).message}`, 'error');
    } finally {
      actionTaskId = null;
    }
  }

  async function completeOverdueBatch() {
    if (overdueTasks.length === 0) {
      toast('No overdue tasks to complete', 'info');
      return;
    }

    queueBatchAction = 'complete';
    try {
      await completeOverdueBatchRequest(overdueTasks);
      const overdueIds = new Set(overdueTasks.map((task) => task.id));
      pendingTasks = pendingTasks.filter((task) => !overdueIds.has(task.id));
      toast(`Completed ${overdueTasks.length} overdue tasks`, 'success');
    } catch (error: unknown) {
      toast(`Failed to complete overdue tasks: ${(error as Error).message}`, 'error');
    } finally {
      queueBatchAction = null;
    }
  }

  async function deferOverdueBatch() {
    if (overdueTasks.length === 0) {
      toast('No overdue tasks to defer', 'info');
      return;
    }

    queueBatchAction = 'defer';
    try {
      const updated = await deferOverdueBatchRequest(overdueTasks);
      const updatedMap = new Map(updated.map((task) => [task.id, task]));
      pendingTasks = pendingTasks.map((task) => updatedMap.get(task.id) ?? task);
      toast(`Deferred ${updated.length} overdue tasks to tomorrow`, 'success');
    } catch (error: unknown) {
      toast(`Failed to defer overdue tasks: ${(error as Error).message}`, 'error');
    } finally {
      queueBatchAction = null;
    }
  }

  function openTaskPeek(task: Task) {
    peekTask = task;
  }

  function closeTaskPeek() {
    peekTask = null;
  }
  $: ({ overdueTasks, todayTasks, upcomingTasks, topQueue } = classifyQueue(pendingTasks, todayKey, nextWeekKey));
  $: focusMessage = getFocusMessage(overdueTasks.length, todayTasks.length, monthlyCare.length, monthLabel);
  </script>

<div class="page-body">
  {#if !gardenId}
    <section class="today-shell">
      <div class="hero-card empty-shell">
        <p class="eyebrow">Today</p>
        <h1>Select a garden to unlock the daily dashboard.</h1>
        <p>Choose an active garden from the sidebar to load tasks, monthly care, and recommended next actions.</p>
      </div>
    </section>
  {:else}
    <section class="today-shell">
      <div class="hero-card">
        <div>
          <p class="eyebrow">Today</p>
          <h1>{$settingsStore.activeGardenId ? 'Homestead operations center' : 'Daily view'}</h1>
          <p class="hero-subtitle">{dayLabel} · {focusMessage}</p>
        </div>
        <div class="hero-actions">
          <a class="btn btn-primary" href="/tasks">Open tasks</a>
          <a class="btn btn-ghost" href="/care">Seasonal care</a>
        </div>
      </div>

      <div class="metric-grid">
        <a class={overdueCardClass(overdueTasks.length)} href="/tasks" aria-label="Open overdue tasks">
          <div class="metric-head">
            <span class="metric-label">Overdue</span>
            <span class="metric-glyph" aria-hidden="true">!</span>
          </div>
          <strong class:metric-value--alert={overdueTasks.length > 0}>{overdueTasks.length}</strong>
          <small>Needs recovery first</small>
        </a>
        <a class="metric-card metric-link metric-card-accent" href="/tasks" aria-label="Open tasks due today">
          <div class="metric-head">
            <span class="metric-label">Due today</span>
            <span class="metric-glyph" aria-hidden="true">•</span>
          </div>
          <strong>{todayTasks.length}</strong>
          <small>Current execution queue</small>
        </a>
        <a class="metric-card metric-link" href="/tasks" aria-label="Open next 7 days tasks">
          <div class="metric-head">
            <span class="metric-label">Next 7 days</span>
            <span class="metric-glyph" aria-hidden="true">7</span>
          </div>
          <strong>{upcomingTasks.length}</strong>
          <small>Upcoming operational load</small>
        </a>
        <a class="metric-card metric-link" href="/care" aria-label={`Open ${monthLabel} care priorities`}>
          <div class="metric-head">
            <span class="metric-label">{monthLabel} care</span>
            <span class="metric-glyph" aria-hidden="true">✿</span>
          </div>
          <strong>{monthlyCare.length}</strong>
          <small>Seasonal maintenance prompts</small>
        </a>
        <a class="metric-card metric-link" href="/calendar" aria-label="Open weather watch and planning">
          <div class="metric-head">
            <span class="metric-label">Weather watch</span>
            <span class="metric-glyph" aria-hidden="true">°</span>
          </div>
          <strong>{weather.filter((day) => day.frostRisk !== 'none').length}</strong>
          <small>Cold-risk days in next week</small>
        </a>
      </div>

      <div class="scope-bar" role="group" aria-label="Property-scale scope">
        <span class="scope-label">Scope</span>
        <select bind:value={scope.parcelId} on:change={() => { scope.zoneId = null; loadDashboard(gardenId); }}>
          <option value={null}>Whole homestead</option>
          {#each parcels as parcel}
            <option value={parcel.id}>{parcel.name}</option>
          {/each}
        </select>
        <select bind:value={scope.zoneId} on:change={() => loadDashboard(gardenId)} disabled={!scope.parcelId}>
          <option value={null}>Whole parcel</option>
          {#each scopeZones as zone}
            <option value={zone.id}>{zone.name}</option>
          {/each}
        </select>
        {#if scopeLabel}
          <span class="scope-active">📍 {scopeLabel}</span>
        {/if}
      </div>

      <div class="today-grid">
      <article class="panel panel-queue panel-hero-widget">
        {#if queueState.loading}
          <UiStatePanel kind="loading" title="Loading today queue" message="Fetching due and overdue tasks." />
        {:else if queueState.error}
          <UiStatePanel kind="error" title="Queue unavailable" message={queueState.error} />
        {:else if queueState.empty}
          <UiStatePanel kind="empty" title="No open tasks" message="Add work in Tasks or plan your next planting block." />
        {:else}
          <div class="panel-head">
            <div>
              <p class="panel-kicker">Focus queue</p>
              <h2>Start here</h2>
            </div>
            <div class="panel-head-actions">
              <button class="text-action" on:click={completeOverdueBatch} disabled={queueBatchAction !== null || overdueTasks.length === 0}>
                {queueBatchAction === 'complete' ? 'Completing...' : 'Complete overdue'}
              </button>
              <button class="text-action" on:click={deferOverdueBatch} disabled={queueBatchAction !== null || overdueTasks.length === 0}>
                {queueBatchAction === 'defer' ? 'Deferring...' : 'Defer overdue'}
              </button>
              <a href="/tasks">View all</a>
            </div>
          </div>
          <div class="queue-list">
            {#each topQueue as task}
              <div class="queue-item">
                <div>
                  <div class="queue-title-row">
                    <strong>{task.title}</strong>
                    <span class:priority-high={task.priority === 1} class="priority-pill">{priorityLabel(task.priority)}</span>
                  </div>
                  <p>{task.plant ? `${task.plant.emoji} ${task.plant.name}` : 'General garden task'}</p>
                </div>
                <div class="queue-meta">
                  <span>{task.dueDate ?? 'No date'}</span>
                  <span class="queue-category">{task.category}</span>
                </div>
                <div class="queue-actions">
                  <button class="queue-action-btn" on:click={() => openTaskPeek(task)}>
                    Peek
                  </button>
                  <button class="queue-action-btn queue-action-complete" on:click={() => completeTask(task)} disabled={actionTaskId === task.id}>
                    {actionTaskId === task.id ? 'Working…' : 'Complete'}
                  </button>
                  <button class="queue-action-btn" on:click={() => deferTask(task)} disabled={actionTaskId === task.id}>
                    Tomorrow
                  </button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </article>

      <article class="panel panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Seasonal care</p>
            <h2>{monthLabel} priorities</h2>
          </div>
          <a href="/care">Open care</a>
        </div>

        {#if careState.loading}
          <UiStatePanel kind="loading" title="Loading care guidance" message="Collecting monthly care prompts." />
        {:else if careState.error}
          <UiStatePanel kind="error" title="Care unavailable" message={careState.error} />
        {:else if careState.empty}
          <UiStatePanel kind="empty" title="No care prompts" message="Add custom care entries or expand the library." />
        {:else}
          <div class="care-list">
            {#each monthlyCare.slice(0, 5) as entry}
              <div class="care-item">
                <div class="care-item-head">
                  <strong>{entry.title}</strong>
                  <div class="care-item-actions">
                    <button class="text-action" on:click={() => useCareAsTask(entry)}>Use in task</button>
                    <a class="text-action" href={careHref(entry)}>Open record</a>
                  </div>
                </div>
                <span>{careLabel(entry)}</span>
                <p>{entry.instructions}</p>
              </div>
            {/each}
          </div>
        {/if}
      </article>

      <article class="panel panel-actions panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Quick actions</p>
            <h2>Move the system forward</h2>
          </div>
        </div>
        <form class="quick-task-form" on:submit|preventDefault={createQuickTask}>
          <label>
            <span>Quick task</span>
            <input
              bind:value={quickTask.title}
              placeholder="Log the next action"
              maxlength="140"
              required
            />
          </label>
          <div class="quick-task-row">
            <label>
              <span>Category</span>
              <select bind:value={quickTask.category}>
                {#each taskCategories as category}
                  <option value={category.value}>{category.label}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Due</span>
              <input type="date" bind:value={quickTask.dueDate} />
            </label>
            <label>
              <span>Priority</span>
              <select bind:value={quickTask.priority}>
                <option value={1}>High</option>
                <option value={2}>Normal</option>
                <option value={3}>Low</option>
              </select>
            </label>
          </div>
          <div class="quick-task-row quick-task-row-wide">
            <label>
              <span>Recurrence</span>
              <select bind:value={quickTask.recurrenceRule}>
                <option value="">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <label class="notes-field">
              <span>Notes</span>
              <input bind:value={quickTask.notes} placeholder="Capture source details or next-step context" maxlength="400" />
            </label>
          </div>
          <button class="btn btn-primary" type="submit" disabled={creatingTask || !quickTask.title.trim()}>
            {creatingTask ? 'Saving…' : 'Add task'}
          </button>
        </form>
        <div class="action-grid">
          <a class="action-link" href="/tasks">Capture a task</a>
          <a class="action-link" href="/calendar">Review the calendar</a>
          <a class="action-link" href="/guides">Open a guide</a>
          <a class="action-link" href="/">Adjust the map</a>
        </div>
      </article>

      <article class="panel panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Recommendations</p>
            <h2>Rule-based next moves</h2>
            {#if scopeLabel}<span class="panel-scope">📍 {scopeLabel}</span>{/if}
          </div>
          <a href="/tasks">Open queue</a>
        </div>
        {#if recommendations.length === 0}
          <UiStatePanel kind="empty" title="No recommendations" message="Enable planner recommendations to surface automated guidance." />
        {:else}
          <div class="care-list">
            {#each recommendations as rec}
              <div class="care-item">
                <div class="care-item-head">
                  <strong>{rec.title}</strong>
                  <a class="text-action" href={rec.actionHref}>Open</a>
                </div>
                <span>Confidence: {rec.confidence}</span>
                <p>{rec.reason}</p>
              </div>
            {/each}
          </div>
        {/if}
      </article>

      <article class="panel panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Insights</p>
            <h2>Recent trend signals</h2>
          </div>
          <a href="/observations">Open notes</a>
        </div>
        {#if insightsState.loading}
          <UiStatePanel kind="loading" title="Loading insights" message="Analyzing harvest and observation trends." />
        {:else if insightsState.error}
          <UiStatePanel kind="error" title="Insights unavailable" message={insightsState.error} />
        {:else if insightsState.empty}
          <UiStatePanel kind="empty" title="No trend insights" message="Log harvests and observations to generate insight cards." />
        {:else}
          <div class="care-list">
            {#each trendInsights as insight}
              <div class="care-item">
                <div class="care-item-head">
                  <strong>{insight.title}</strong>
                  <a class="text-action" href={insight.actionHref}>Open</a>
                </div>
                <span>Trend: {insight.trend} · Confidence: {insight.confidence}</span>
                <p>{insight.detail}</p>
              </div>
            {/each}
          </div>
        {/if}
      </article>

      <article class="panel panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Weather</p>
            <h2>7-day location forecast</h2>
          </div>
          <a href="/calendar">Open planner</a>
        </div>
        {#if weatherState.loading}
          <UiStatePanel kind="loading" title="Loading weather" message="Fetching normalized daily forecast." />
        {:else if weatherState.error}
          <UiStatePanel kind="error" title="Weather unavailable" message={weatherState.error} />
        {:else if weatherState.empty}
          <UiStatePanel kind="empty" title="No forecast data" message="Set garden location coordinates to enable weather prompts." />
        {:else}
          <div class="queue-list">
            {#each weather as day}
              <div class="queue-item">
                <div>
                  <div class="queue-title-row">
                    <strong>{day.date}</strong>
                    <span class="priority-pill">{day.frostRisk}</span>
                  </div>
                  <p>Precipitation {day.precipitationMm.toFixed(1)} mm</p>
                </div>
                <div class="queue-meta">
                  <span>Min {day.minTempC.toFixed(1)}C</span>
                  <span>Max {day.maxTempC.toFixed(1)}C</span>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </article>

      <article class="panel panel-soft-widget">
        <div class="panel-head">
          <div>
            <p class="panel-kicker">Featured guides</p>
            <h2>Reference while you work</h2>
          </div>
          <a href="/guides">Browse library</a>
        </div>

        {#if guideState.loading}
          <UiStatePanel kind="loading" title="Loading guides" message="Fetching featured references." />
        {:else if guideState.error}
          <UiStatePanel kind="error" title="Guides unavailable" message={guideState.error} />
        {:else if guideState.empty}
          <UiStatePanel kind="empty" title="No featured guides" message="Mark key guides as featured to surface them here." />
        {:else}
          <div class="guide-list">
            {#each featuredGuides as guide}
              <div class="guide-item">
                <div>
                  <span class="guide-emoji">{guide.heroEmoji || '📘'}</span>
                  <a href={`/guides?slug=${guide.slug}`} style="color:inherit;text-decoration:none"><strong>{guide.title}</strong></a>
                </div>
                <p>{guide.summary}</p>
                <button class="text-action" on:click={() => useGuideAsTask(guide)} disabled={creatingTask}>Add to tasks</button>
              </div>
            {/each}
          </div>
        {/if}
      </article>
      </div>

      <WidgetPeekModal
        open={Boolean(peekTask)}
        title={peekTask?.title ?? ''}
        subtitle="Queue quick view"
        on:close={closeTaskPeek}
      >
        {#if peekTask}
          <div class="peek-line"><strong>Status</strong><span>{peekTask.done ? 'Completed' : 'Pending'}</span></div>
          <div class="peek-line"><strong>Category</strong><span>{peekTask.category}</span></div>
          <div class="peek-line"><strong>Priority</strong><span>{priorityLabel(peekTask.priority)}</span></div>
          <div class="peek-line"><strong>Due</strong><span>{peekTask.dueDate ?? 'No due date'}</span></div>
          <div class="peek-line"><strong>Plant</strong><span>{peekTask.plant ? `${peekTask.plant.emoji} ${peekTask.plant.name}` : 'General task'}</span></div>
          {#if peekTaskSourceLink}
            <div class="peek-line"><strong>Record</strong><a href={peekTaskSourceLink.href}>{peekTaskSourceLink.label}</a></div>
          {/if}
          {#if peekTask.notes}
            <div class="peek-notes">
              <strong>Notes</strong>
              <p>{peekTask.notes}</p>
            </div>
          {/if}
        {/if}
        <div slot="footer">
          {#if peekTask}
            <button class="btn btn-ghost btn-sm" on:click={closeTaskPeek}>Close</button>
            {#if peekTaskSourceLink}
              <a class="btn btn-ghost btn-sm" href={peekTaskSourceLink.href}>{peekTaskSourceLink.label}</a>
            {/if}
            <a class="btn btn-ghost btn-sm" href="/tasks">Open tasks</a>
            <button class="btn btn-ghost btn-sm" on:click={() => { if (peekTask) deferTask(peekTask); }} disabled={actionTaskId === peekTask.id}>Tomorrow</button>
            <button class="btn btn-primary btn-sm" on:click={() => { if (peekTask) completeTask(peekTask); }} disabled={actionTaskId === peekTask.id}>
              {actionTaskId === peekTask.id ? 'Working…' : 'Complete'}
            </button>
          {/if}
        </div>
      </WidgetPeekModal>
    </section>
  {/if}
</div>

<style>
  .today-shell {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 4px;
  }

  .hero-card {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 20px;
    padding: 28px 30px;
    border-radius: 30px;
    background:
      radial-gradient(circle at top right, var(--panel-glow), transparent 32%),
      radial-gradient(circle at left center, rgba(157, 181, 163, 0.18), transparent 38%),
      linear-gradient(135deg, rgba(82, 113, 94, 0.96), rgba(47, 67, 55, 0.96));
    color: #f7fbf8;
    border: 1px solid rgba(255, 255, 255, 0.08);
    box-shadow: var(--shadow-md);
    position: relative;
    overflow: hidden;
  }

  .hero-card::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(255,255,255,0.02), rgba(255,255,255,0.08), rgba(255,255,255,0.02));
    pointer-events: none;
  }

  .empty-shell {
    display: block;
  }

  .eyebrow,
  .panel-kicker,
  .metric-label {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    opacity: 0.78;
  }

  h1,
  h2,
  p {
    margin: 0;
  }

  h1 {
    font-size: clamp(28px, 5vw, 42px);
    line-height: 1.02;
    max-width: 12ch;
  }

  .hero-subtitle {
    margin-top: 10px;
    max-width: 58ch;
    color: rgba(247, 251, 248, 0.76);
  }

  .hero-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  .metric-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
  }

  .metric-card {
    padding: 16px 18px 18px;
    border-radius: 22px;
    background:
      linear-gradient(180deg, rgba(255,255,255,0.32), transparent 48%),
      var(--bg-raised);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-sm);
    min-height: 116px;
    transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition);
  }

  .metric-link {
    display: block;
    text-decoration: none;
    color: inherit;
  }

  .metric-card:hover,
  .metric-link:focus-visible {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
    border-color: var(--border-strong);
  }

  .metric-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .metric-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .metric-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 10px;
    background: rgba(37, 55, 45, 0.06);
    color: var(--text-soft);
    font-size: 13px;
    font-weight: 700;
  }

  .metric-card strong {
    display: block;
    font-size: 36px;
    line-height: 1;
    margin-bottom: 8px;
  }

  .metric-card small {
    color: var(--text-soft);
  }

  .metric-card-danger {
    border-color: rgba(172, 94, 85, 0.18);
    background: linear-gradient(180deg, rgba(172, 94, 85, 0.08), rgba(255, 255, 255, 0.16)), var(--bg-raised);
  }

  .metric-card-neutral {
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.0), rgba(255, 255, 255, 0.08)), var(--bg-raised);
  }

  .metric-value--alert {
    color: var(--alert-rose);
  }

  .metric-card-accent {
    border-color: rgba(111, 145, 123, 0.2);
    background: linear-gradient(180deg, rgba(111, 145, 123, 0.12), rgba(255, 255, 255, 0.16)), var(--bg-raised);
  }

  .panel-head-actions {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .today-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
    border-radius: 26px;
    background:
      linear-gradient(180deg, rgba(255,255,255,0.24), transparent 58%),
      var(--bg-raised);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-sm);
    position: relative;
    overflow: hidden;
    transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition);
  }

  .panel:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
    border-color: var(--border-strong);
  }

  .panel::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 1px;
    background: rgba(255,255,255,0.5);
    pointer-events: none;
  }

  .panel-hero-widget {
    background:
      radial-gradient(circle at top right, rgba(213, 192, 149, 0.1), transparent 26%),
      linear-gradient(180deg, rgba(111,145,123,0.12), rgba(111,145,123,0.02) 56%),
      var(--bg-raised);
  }

  .panel-soft-widget {
    background:
      radial-gradient(circle at top right, rgba(157, 181, 163, 0.1), transparent 22%),
      linear-gradient(180deg, rgba(255,255,255,0.24), transparent 58%),
      var(--bg-raised);
  }

  .panel-head {
    display: flex;
    justify-content: space-between;
    align-items: start;
    gap: 16px;
  }

  .panel-head a {
    color: var(--accent);
    text-decoration: none;
    font-weight: 700;
  }

  .panel-queue {
    grid-row: span 2;
  }

  .queue-list,
  .care-list,
  .guide-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .queue-item,
  .care-item,
  .guide-item {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border-radius: 18px;
    background: color-mix(in srgb, var(--panel-tint) 100%, var(--bg-raised));
    border: 1px solid rgba(111, 145, 123, 0.14);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.35);
    transition: transform var(--transition), border-color var(--transition), background var(--transition);
  }

  .queue-item:hover,
  .care-item:hover,
  .guide-item:hover {
    transform: translateY(-1px);
    border-color: rgba(111, 145, 123, 0.22);
  }

  .queue-item p,
  .care-item p,
  .guide-item p {
    color: var(--text-soft);
    margin-top: 4px;
  }

  .queue-item {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .queue-title-row {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }


  .queue-meta {
    display: flex;
    flex-direction: column;
    align-items: end;
    gap: 6px;
    font-size: 12px;
    color: var(--text-soft);
    min-width: 100px;
  }

  .queue-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-left: auto;
  }

  .queue-action-btn {
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.52);
    color: var(--text);
    border-radius: 999px;
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    transition: all var(--transition);
  }

  .queue-action-btn:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .queue-action-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .peek-line {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px dashed rgba(111, 145, 123, 0.22);
    font-size: 13px;
  }

  .peek-line strong {
    color: var(--text-soft);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .peek-notes {
    margin-top: 6px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(111, 145, 123, 0.18);
    background: rgba(255, 255, 255, 0.4);
  }

  .peek-notes strong {
    display: block;
    margin-bottom: 6px;
    color: var(--text-soft);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .peek-notes p {
    margin: 0;
    color: var(--text);
  }

  .queue-action-complete {
    background: var(--accent);
    color: #fff;
    border-color: transparent;
  }

  .queue-action-complete:hover:not(:disabled) {
    color: #fff;
    background: var(--accent-hover);
  }

  .queue-category,
  .priority-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 9px;
    border-radius: 999px;
    background: rgba(37, 55, 45, 0.08);
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .priority-high {
    background: rgba(172, 94, 85, 0.14);
    color: #8e473f;
  }

  .care-item,
  .guide-item {
    flex-direction: column;
    text-decoration: none;
    color: inherit;
  }

  .care-item-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }

  .care-item-actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .text-action {
    color: var(--accent);
    text-decoration: none;
    font-size: 12px;
    font-weight: 700;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
  }

  .care-item span,
  .guide-item div {
    color: var(--text-soft);
    user-select: none;
    cursor: default;
  }

  .action-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .quick-task-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border: 1px solid rgba(111, 145, 123, 0.18);
    background: color-mix(in srgb, var(--panel-tint) 100%, var(--bg-raised));
    border-radius: 16px;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.32);
  }

  .quick-task-form label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-soft);
  }

  .quick-task-form input,
  .quick-task-form select {
    border: 1px solid var(--border);
    background: var(--bg-raised);
    color: var(--text);
    border-radius: 10px;
    padding: 9px 10px;
    font-size: 13px;
  }

  .quick-task-form input:focus,
  .quick-task-form select:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 2px rgba(79, 138, 105, 0.2);
  }

  .quick-task-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .quick-task-row-wide {
    grid-template-columns: 180px minmax(0, 1fr);
  }

  .notes-field {
    min-width: 0;
  }

  .action-link {
    padding: 14px 16px;
    border-radius: 18px;
    background: linear-gradient(180deg, rgba(157,181,163,0.14), rgba(255,255,255,0.2)), var(--bg-raised);
    border: 1px solid rgba(111, 145, 123, 0.14);
    text-decoration: none;
    color: var(--text);
    font-weight: 700;
    box-shadow: var(--shadow-xs);
    transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition);
  }

  .action-link:hover {
    transform: translateY(-1px);
    box-shadow: var(--shadow-sm);
    border-color: rgba(111, 145, 123, 0.2);
  }

  .guide-emoji {
    margin-right: 8px;
  }

  @media (max-width: 1100px) {
    .metric-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .today-grid {
      grid-template-columns: 1fr;
    }

    .panel-queue {
      grid-row: auto;
    }
  }

  @media (max-width: 720px) {
    .today-shell {
      padding: 16px 16px 88px;
    }

    .hero-card {
      flex-direction: column;
      align-items: start;
    }

    .metric-grid,
    .action-grid,
    .quick-task-row {
      grid-template-columns: 1fr;
    }

    .queue-item {
      flex-direction: column;
    }

    .care-item-head {
      flex-direction: column;
      align-items: start;
    }

    .queue-meta {
      align-items: start;
      min-width: 0;
    }

    .queue-actions {
      margin-left: 0;
      width: 100%;
    }

    .queue-action-btn {
      flex: 1;
    }
  }

  .scope-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px 14px;
    border-radius: 16px;
    background: var(--bg-raised);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-xs);
  }
  .scope-label {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-soft);
  }
  .scope-bar select {
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.6);
    color: var(--text);
    font-size: 12px;
  }
  .scope-bar select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .scope-active {
    margin-left: auto;
    font-size: 12px;
    font-weight: 600;
    color: var(--accent);
  }
  .panel-scope {
    display: inline-block;
    margin-top: 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
  }
</style>