<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import type { SuccessionSchedule, SeedingEvent, PlantTemplate } from '$lib/types.js';

  let schedules: SuccessionSchedule[] = [];
  let events: SeedingEvent[] = [];
  let plants: PlantTemplate[] = [];
  let showAddForm = false;

  let newSched = {
    plantTemplateId: null as number | null,
    intervalDays: 14,
    numSuccessions: 3,
    firstStartDate: new Date().toISOString().slice(0, 10),
    notes: '',
    generateTasks: true,
  };

  $: gardenId = $settingsStore.activeGardenId;

  onMount(async () => {
    plants = await api.plants.list();
    await load();
  });
  $: if (gardenId) load();

  async function load() {
    if (!gardenId) return;
    [schedules, events] = await Promise.all([
      api.gardens.succession.list(gardenId),
      api.gardens.succession.seedingEvents(gardenId),
    ]);
  }

  async function createSchedule() {
    if (!gardenId) return;
    try {
      const s = await api.gardens.succession.create(gardenId, newSched);
      schedules = [...schedules, s];
      await load();
      showAddForm = false;
      toast('Succession schedule created', 'success');
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    }
  }

  async function deleteSchedule(id: number) {
    if (!confirm('Delete this succession schedule and its seeding events?')) return;
    await api.succession.delete(id);
    await load();
    toast('Schedule deleted', 'success');
  }

  async function toggleEvent(event: SeedingEvent) {
    const updated = await api.succession.updateSeedingEvent(event.id, { done: !event.done });
    events = events.map(e => e.id === event.id ? updated : e);
  }

  function getEventsForSchedule(schedId: number) {
    return events.filter(e => e.successionScheduleId === schedId)
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  }

  function addDays(dateStr: string, days: number): string {
    const d = new Date(dateStr);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  const today = new Date().toISOString().slice(0, 10);
</script>

<div class="page-header">
  <h1>Succession Planting</h1>
  <button class="btn btn-primary" on:click={() => showAddForm = !showAddForm}>+ Schedule</button>
</div>

{#if showAddForm}
  <div class="card" style="margin: 0 20px 12px">
    <div style="display:grid;grid-template-columns:1fr 100px 120px 160px;gap:8px;align-items:end">
      <div>
        <span class="label">Plant</span>
        <select bind:value={newSched.plantTemplateId} style="width:100%">
          <option value={null}>— Select —</option>
          {#each plants as p}<option value={p.id}>{p.emoji} {p.name}</option>{/each}
        </select>
      </div>
      <div>
        <span class="label">Interval (days)</span>
        <input type="number" bind:value={newSched.intervalDays} min="7" max="90" style="width:100%"/>
      </div>
      <div>
        <span class="label"># Successions</span>
        <input type="number" bind:value={newSched.numSuccessions} min="2" max="20" style="width:100%"/>
      </div>
      <div>
        <span class="label">First sow date</span>
        <input type="date" bind:value={newSched.firstStartDate} style="width:100%"/>
      </div>
    </div>
    <div style="margin-top:8px;display:flex;align-items:center;gap:12px">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={newSched.generateTasks}/> Auto-create tasks
      </label>
      <input bind:value={newSched.notes} placeholder="Notes…" style="flex:1"/>
    </div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn btn-primary" on:click={createSchedule}>Create schedule</button>
      <button class="btn btn-ghost" on:click={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body" style="display:flex;flex-direction:column;gap:16px">
  {#each schedules as sched (sched.id)}
    {@const schedEvents = getEventsForSchedule(sched.id)}
    <div class="card sched-card">
      <div class="sched-header">
        <span class="sched-emoji">{sched.plant?.emoji ?? '🌱'}</span>
        <div class="sched-info">
          <strong>{sched.plant?.name ?? 'Unknown plant'}</strong>
          <span>Every {sched.intervalDays} days · {sched.numSuccessions} rounds · starts {sched.firstStartDate}</span>
        </div>
        <div class="sched-meta">
          <span class="badge">Last: {sched.lastStartDate}</span>
        </div>
        <button class="btn btn-ghost btn-sm" on:click={() => deleteSchedule(sched.id)}>Delete</button>
      </div>

      <!-- Gantt-style timeline -->
      <div class="gantt">
        {#each schedEvents as event, i}
          {@const harvestStart = addDays(event.scheduledDate, sched.plant ? 60 : 60)}
          <div class="gantt-row">
            <div class="gantt-label">#{i + 1}</div>
            <div class="gantt-bar-area">
              <div
                class="gantt-sow-bar"
                class:is-done={event.done}
                class:is-overdue={!event.done && event.scheduledDate < today}
                title="Sow: {event.scheduledDate}"
              >
                {event.scheduledDate}
                {#if event.done}✓{/if}
              </div>
              <div class="gantt-grow-bar"></div>
              <div class="gantt-harvest-bar" title="Expected harvest window">harvest →</div>
            </div>
            <button
              class="event-check"
              class:is-done={event.done}
              on:click={() => toggleEvent(event)}
              title="Mark {event.done ? 'undone' : 'done'}"
            >{event.done ? '✓' : '○'}</button>
          </div>
        {/each}
      </div>

      {#if sched.notes}
        <p style="font-size:12px;color:var(--text-soft);margin-top:8px">{sched.notes}</p>
      {/if}
    </div>
  {:else}
    <div class="empty-state card">
      <h3>No succession schedules yet</h3>
      <p>Create a schedule for crops like lettuce, cilantro, or radishes to stagger your harvests and avoid feast-and-famine cycles.</p>
    </div>
  {/each}
</div>

<style>
  .sched-card { padding:18px; }
  .sched-card:hover { box-shadow:var(--shadow-md);border-color:var(--border-strong);transform:translateY(-2px); }
  .sched-header { display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap; }
  .sched-emoji { font-size:32px; }
  .sched-info { flex:1; }
  .sched-info strong { display:block;font-size:15px; }
  .sched-info span { font-size:12px;color:var(--text-soft); }
  .sched-meta { display:flex;gap:4px; }

  .gantt { display:flex;flex-direction:column;gap:5px; }
  .gantt-row { display:flex;align-items:center;gap:8px;height:30px; }
  .gantt-label { width:24px;font-size:11px;font-weight:700;color:var(--text-soft);text-align:right; }
  .gantt-bar-area { flex:1;display:flex;gap:3px;align-items:center;height:22px; }

  .gantt-sow-bar {
    padding:0 10px;height:22px;border-radius:var(--r);
    background:var(--moss);color:#fff;font-size:10px;
    display:flex;align-items:center;gap:4px;font-weight:600;
    white-space:nowrap;transition:all var(--transition);box-shadow:var(--shadow-xs);
  }
  .gantt-sow-bar.is-done { background:var(--text-soft);opacity:0.45; }
  .gantt-sow-bar.is-overdue { background:rgba(172,94,85,0.85);color:#fff; }

  .gantt-grow-bar { flex:0 0 60px;height:6px;background:rgba(90,140,60,0.2);border-radius:3px; }
  .gantt-harvest-bar { flex:0 0 80px;height:16px;background:rgba(192,120,32,0.15);border-radius:var(--r);font-size:9px;display:flex;align-items:center;padding:0 8px;color:var(--harvest);font-weight:700; }

  .event-check { background:none;border:none;cursor:pointer;font-size:18px;color:var(--text-soft);transition:color var(--transition);width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center; }
  .event-check:hover { background:var(--paper); }
  .event-check.is-done { color:var(--accent); }

  .empty-state { padding:48px 32px;text-align:center; }
  .empty-state h3 { margin-bottom:10px;font-size:18px; }
  .empty-state p { color:var(--text-soft);font-size:13.5px;max-width:420px;margin:0 auto;line-height:1.6; }
</style>
