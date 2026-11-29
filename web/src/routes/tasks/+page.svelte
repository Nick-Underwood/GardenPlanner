<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { api } from '$lib/api.js';
  import { settingsStore, toast, filterStore } from '$lib/stores/index.js';
  import { spatialHierarchyStore } from '$lib/stores/spatialHierarchy.js';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import WidgetPeekModal from '$lib/components/WidgetPeekModal.svelte';
  import { getTaskSourceLink } from '$lib/taskSources.js';
  import { toUiState } from '$lib/uiState.js';
  import type { Task, TaskCategory, Variety } from '$lib/types.js';
  import type { TaskFilterState } from '$lib/stores/filter.js';
  import { makeDraggable, makeDropTarget, type DragData } from '$lib/dnd.js';
  import { pushUndo } from '$lib/stores/undo.js';

  let tasks: Task[] = [];
  let loadingTasks = false;
  let errorMessage = '';
  let filterVarietyId = '';
  let varieties: Variety[] = [];
  let showAddForm = false;
  let peekTask: Task | null = null;

  let newTask = {
    title: '',
    category: 'other' as TaskCategory,
    dueDate: '',
    priority: 2 as 1 | 2 | 3,
    recurrenceRule: '',
    notes: '',
    parcelId: null as number | null,
    zoneId: null as number | null,
  };

  $: gardenId = $settingsStore.activeGardenId;

  // Spatial hierarchy (ADR-0004 H3): selectable parcels/zones for task linkage.
  let parcels = get(spatialHierarchyStore).parcels;
  let zones = get(spatialHierarchyStore).zones;
  spatialHierarchyStore.subscribe((h) => {
    parcels = h.parcels;
    zones = h.zones;
  });
  $: selectableZones = newTask.parcelId
    ? zones.filter((z) => z.parcelId === newTask.parcelId)
    : zones;

  let filterState: TaskFilterState = { filter: 'all', filterDone: null };
  filterStore.subscribe((v) => { filterState = v; });

  onMount(() => {
    if (gardenId) void spatialHierarchyStore.load(gardenId).catch(() => null);
    loadTasks();
    void loadVarieties();
  });
  $: if (gardenId) { void spatialHierarchyStore.load(gardenId).catch(() => null); loadTasks(); }

  // ADR-0004 H3: shared location-label helper (single source of truth).
  const locationLabel = spatialHierarchyStore.locationLabel;

  async function loadVarieties() {
    try {
      varieties = await api.varieties.list();
    } catch {
      varieties = [];
    }
  }

  async function loadTasks() {
    if (!gardenId) return;
    loadingTasks = true;
    errorMessage = '';
    try {
      tasks = await api.tasks.list({
        gardenId,
        varietyId: filterVarietyId ? Number(filterVarietyId) : undefined,
        done: filterState.filterDone === null ? undefined : filterState.filterDone,
        filter: filterState.filter === 'all' ? undefined : filterState.filter,
      });
    } catch (error: unknown) {
      errorMessage = (error as Error).message;
      toast(`Failed to load tasks: ${(error as Error).message}`, 'error');
    } finally {
      loadingTasks = false;
    }
  }

  // M3: drag-and-drop reorder (client-first; persists order locally, undoable)
  function reorderTasks(fromId: number | string, toId: number | string) {
    const fromIdx = tasks.findIndex((t) => String(t.id) === String(fromId));
    const toIdx = tasks.findIndex((t) => String(t.id) === String(toId));
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const snapshot = tasks.slice();
    const moved = tasks[fromIdx];
    const next = tasks.slice();
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    tasks = next;
    pushUndo('Reorder task', () => { tasks = snapshot; });
    toast('Task moved', 'success', 2000);
  }

  function onTaskDrop(data: DragData, targetId: string) {
    reorderTasks(data.id, targetId);
  }

  async function createTask() {
    if (!gardenId || !newTask.title) return;
    try {
      const t = await api.tasks.create({ ...newTask, gardenId });
      tasks = [t, ...tasks];
      showAddForm = false;
      newTask = { title: '', category: 'other', dueDate: '', priority: 2, recurrenceRule: '', notes: '', parcelId: null, zoneId: null };
      toast('Task created', 'success');
    } catch (error: unknown) {
      toast(`Failed to create task: ${(error as Error).message}`, 'error');
    }
  }

  async function toggleDone(task: Task) {
    try {
      const updated = await api.tasks.update(task.id, { done: !task.done });
      tasks = tasks.map(t => t.id === task.id ? updated : t);
    } catch (error: unknown) {
      toast(`Failed to update task: ${(error as Error).message}`, 'error');
    }
  }

  async function deleteTask(id: number) {
    try {
      await api.tasks.delete(id);
      tasks = tasks.filter(t => t.id !== id);
      toast('Task deleted', 'success');
    } catch (error: unknown) {
      toast(`Failed to delete task: ${(error as Error).message}`, 'error');
    }
  }

  function openTaskPeek(task: Task) {
    peekTask = task;
  }

  function closeTaskPeek() {
    peekTask = null;
  }

  const today = new Date().toISOString().slice(0, 10);
  function isOverdue(t: Task) { return !t.done && t.dueDate && t.dueDate < today; }

  const categoryIcons: Record<TaskCategory, string> = {
    water: '◌', fertilize: '⊕', prune: '✂', harvest: '◆',
    spray: '≋', plant: '↓', build: '⊞', other: '·',
  };

  const priorityLabel = ['', 'High', 'Normal', 'Low'];
  const priorityColor = ['', '#c0392b', 'var(--text-soft)', '#aaa'];
  $: tasksState = toUiState(loadingTasks, errorMessage, tasks.length);
  $: peekTaskSourceLink = peekTask ? getTaskSourceLink(peekTask) : null;
</script>

<div class="page-header">
  <h1>Tasks</h1>
  <button class="btn btn-primary" on:click={() => showAddForm = !showAddForm}>+ Task</button>
</div>

{#if showAddForm}
  <div class="card" style="margin: 0 20px 12px">
    <div class="task-form-grid task-form-grid-main">
      <div><span class="label">Title *</span><input bind:value={newTask.title} style="width:100%"/></div>
      <div><span class="label">Category</span>
        <select bind:value={newTask.category} style="width:100%">
          {#each Object.keys(categoryIcons) as cat}
            <option value={cat}>{categoryIcons[cat as TaskCategory]} {cat}</option>
          {/each}
        </select>
      </div>
      <div><span class="label">Due date</span><input type="date" bind:value={newTask.dueDate} style="width:100%"/></div>
      <div><span class="label">Priority</span>
        <select bind:value={newTask.priority} style="width:100%">
          <option value={1}>High</option>
          <option value={2}>Normal</option>
          <option value={3}>Low</option>
        </select>
      </div>
    </div>
    <div class="task-form-grid task-form-grid-secondary" style="margin-top:8px">
      <div><span class="label">Notes</span><input bind:value={newTask.notes} style="width:100%"/></div>
      <div><span class="label">Recurrence</span>
        <select bind:value={newTask.recurrenceRule} style="width:100%">
          <option value="">One-time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
    </div>
    <div class="task-form-grid task-form-grid-secondary" style="margin-top:8px">
      <div><span class="label">Parcel (location)</span>
        <select
          bind:value={newTask.parcelId}
          on:change={() => { newTask.zoneId = null; }}
          style="width:100%"
        >
          <option value={null}>— No location —</option>
          {#each parcels as parcel}
            <option value={parcel.id}>{parcel.name}</option>
          {/each}
        </select>
      </div>
      <div><span class="label">Zone (optional)</span>
        <select bind:value={newTask.zoneId} style="width:100%" disabled={!newTask.parcelId}>
          <option value={null}>— Whole parcel —</option>
          {#each selectableZones as zone}
            <option value={zone.id}>{zone.name}</option>
          {/each}
        </select>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn btn-primary" on:click={createTask} disabled={!newTask.title}>Add task</button>
      <button class="btn btn-ghost" on:click={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  {#if tasksState.loading}
    <UiStatePanel kind="loading" title="Loading tasks" message="Fetching the active task queue." />
  {:else if tasksState.error}
    <UiStatePanel kind="error" title="Tasks unavailable" message={tasksState.error} />
  {/if}

  <!-- Filters -->
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center" role="tablist" aria-label="Task filters">
    {#each ['all','today','week','overdue'] as f}
      <button class="filter-chip" role="tab" aria-selected={filterState.filter === f && filterState.filterDone === null} class:is-active={filterState.filter === f && filterState.filterDone === null}
        on:click={async () => { filterStore.setFilter(f as typeof filterState.filter); await loadTasks(); }}
      >{f === 'all' ? 'All' : f === 'week' ? 'This week' : f.charAt(0).toUpperCase() + f.slice(1)}</button>
    {/each}
    <button class="filter-chip" role="tab" aria-selected={filterState.filter === 'all' && filterState.filterDone === false} class:is-active={filterState.filter === 'all' && filterState.filterDone === false}
      on:click={async () => { filterStore.setFilterDone(filterState.filterDone === false ? null : false); await loadTasks(); }}
    >Pending</button>
    <button class="filter-chip" role="tab" aria-selected={filterState.filter === 'all' && filterState.filterDone === true} class:is-active={filterState.filter === 'all' && filterState.filterDone === true}
      on:click={async () => { filterStore.setFilterDone(filterState.filterDone === true ? null : true); await loadTasks(); }}
    >Done</button>

    <select bind:value={filterVarietyId} on:change={loadTasks} style="margin-left:auto;max-width:280px">
      <option value="">All varieties</option>
      {#each varieties as variety}
        <option value={variety.id}>{variety.name}</option>
      {/each}
    </select>
  </div>

  <!-- Task list -->
  <div class="task-list">
    {#each tasks as task (task.id)}
      <div
        class="task-row"
        class:is-done={task.done}
        class:is-overdue={isOverdue(task)}
        use:makeDraggable={{ type: 'task', id: task.id }}
        use:makeDropTarget={{ accepts: 'task', id: String(task.id), onDrop: (data: DragData) => onTaskDrop(data, String(task.id)) }}
      >
        <button
          class="task-check"
          class:is-checked={task.done}
          aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}
          on:click={() => toggleDone(task)}
        >
          {#if task.done}✓{:else}&nbsp;{/if}
        </button>

        <div class="task-icon">{categoryIcons[task.category]}</div>

        <div class="task-body">
          <div class="task-title">{task.title}</div>
          <div class="task-meta">
            {#if task.plant}<span>{task.plant.emoji} {task.plant.name}</span>{/if}
            {#if task.dueDate}
              <span class:overdue-text={isOverdue(task)}>
                {isOverdue(task) ? '⚠ Overdue · ' : ''}{task.dueDate}
              </span>
            {/if}
            {#if task.recurrenceRule}<span>↻ {task.recurrenceRule}</span>{/if}
            {#if locationLabel(task)}<span>{locationLabel(task)}</span>{/if}
            <span style="color:{priorityColor[task.priority]}">{priorityLabel[task.priority]}</span>
          </div>
        </div>

        <button class="task-peek" title="Quick peek" on:click={() => openTaskPeek(task)}>Peek</button>
        <button class="task-delete" title="Delete" on:click={() => deleteTask(task.id)}>×</button>
      </div>
    {:else}
      <UiStatePanel kind="empty" title="No tasks found" message="Try another filter or add a task." />
    {/each}
  </div>
</div>

<WidgetPeekModal
  open={Boolean(peekTask)}
  title={peekTask?.title ?? ''}
  subtitle="Task quick view"
  on:close={closeTaskPeek}
>
  {#if peekTask}
    <div class="peek-line"><strong>Status</strong><span>{peekTask.done ? 'Completed' : 'Pending'}</span></div>
    <div class="peek-line"><strong>Category</strong><span>{peekTask.category}</span></div>
    <div class="peek-line"><strong>Priority</strong><span>{priorityLabel[peekTask.priority]}</span></div>
    {#if locationLabel(peekTask)}
      <div class="peek-line"><strong>Location</strong><span>{locationLabel(peekTask)}</span></div>
    {/if}
    <div class="peek-line"><strong>Due</strong><span>{peekTask.dueDate ?? 'No due date'}</span></div>
    {#if peekTask.sourceType && peekTask.sourceType !== 'manual'}
      <div class="peek-line"><strong>Source</strong><span>{peekTask.sourceType}</span></div>
    {/if}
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
      <button class="btn btn-ghost btn-sm" on:click={() => { if (peekTask) toggleDone(peekTask); }}>{peekTask.done ? 'Mark pending' : 'Mark done'}</button>
      <button class="btn btn-danger btn-sm" on:click={() => { if (peekTask) { deleteTask(peekTask.id); closeTaskPeek(); } }}>Delete</button>
    {/if}
  </div>
</WidgetPeekModal>

<style>
  .filter-chip {
    padding: 5px 14px; border-radius: 20px; font-size: 12px; font-weight: 600;
    border: 1px solid var(--border); background: rgba(255,255,255,0.48); color: var(--text);
    cursor: pointer; transition: all var(--transition); box-shadow: var(--shadow-xs);
    backdrop-filter: blur(6px);
  }
  .filter-chip:hover {
    background: rgba(255,255,255,0.72);
    border-color: var(--border-strong);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }
  .filter-chip.is-active {
    background: var(--accent);
    color: #fff;
    border-color: transparent;
    box-shadow: var(--shadow-sm);
  }

  .task-list { display: flex; flex-direction: column; gap: 8px; }
  .task-row {
    display: flex; align-items: center; gap: 12px;
    padding: 13px 16px; border-radius: 18px;
    background:
      linear-gradient(180deg, rgba(255,255,255,0.28), transparent 56%),
      var(--bg-raised);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-xs);
    transition: all var(--transition);
    cursor: grab;
  }
  .task-row:active { cursor: grabbing; }
  .task-row:hover {
    box-shadow: var(--shadow-md);
    border-color: var(--border-strong);
    transform: translateY(-1px);
  }
  .task-row.is-done { opacity: 0.4; }
  .task-row.is-overdue {
    border-color: rgba(172,94,85,0.22);
    background:
      linear-gradient(180deg, rgba(172,94,85,0.06), transparent 50%),
      var(--bg-raised);
  }

  .task-check {
    width: 22px; height: 22px; border-radius: 8px;
    border: 2px solid var(--border-strong);
    background: rgba(255,255,255,0.52);
    display: flex; align-items: center; justify-content: center;
    font-size: 12px; font-weight: 700; cursor: pointer;
    transition: all var(--transition); flex-shrink: 0;
  }
  .task-check:hover { border-color: var(--accent); background: rgba(255,255,255,0.8); }
  .task-check.is-checked { background: var(--accent); border-color: var(--accent); color: #fff; }

  .task-icon { font-size: 17px; flex-shrink: 0; }
  .task-body { flex: 1; min-width: 0; }
  .task-title { font-size: 13.5px; font-weight: 500; }
  .task-meta { display: flex; gap: 10px; flex-wrap: wrap; font-size: 11px; color: var(--text-soft); margin-top: 3px; user-select: none; }
  .overdue-text { color: #8e473f; font-weight: 600; }
  .task-delete {
    width: 28px; height: 28px; border-radius: 50%;
    background: none; border: none; cursor: pointer;
    color: var(--text-soft); font-size: 18px;
    display: flex; align-items: center; justify-content: center;
    opacity: 0; transition: all var(--transition);
  }
  .task-row:focus-within .task-delete { opacity: 1; }
  .task-row:hover .task-delete { opacity: 1; }
  .task-delete:hover { background: rgba(172,94,85,0.18); color: #8e473f; }
  .task-delete:focus-visible {
    opacity: 1;
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    background: rgba(157, 181, 163, 0.24);
    color: var(--text);
  }

  .task-peek {
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.54);
    color: var(--text-soft);
    border-radius: 999px;
    padding: 6px 10px;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition: all var(--transition);
  }

  .task-peek:hover {
    border-color: var(--border-strong);
    color: var(--text);
    box-shadow: var(--shadow-xs);
  }
  .task-peek:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-color: var(--border-strong);
  }

  .task-form-grid {
    display: grid;
    gap: 8px;
    align-items: end;
  }

  .task-form-grid-main {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 120px 80px;
  }

  .task-form-grid-secondary {
    grid-template-columns: minmax(0, 1fr) 200px;
  }

  @media (max-width: 720px) {
    .task-form-grid-main,
    .task-form-grid-secondary {
      grid-template-columns: minmax(0, 1fr);
    }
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
</style>
