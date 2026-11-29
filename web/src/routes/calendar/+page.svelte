<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { api } from '$lib/api.js';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import { toUiState } from '$lib/uiState.js';
  import { fetchWeatherSummary, type DailyForecast } from '$lib/weather.js';
  import { isFeatureEnabled } from '$lib/featureFlags.js';
  import { settingsStore, gardenStore, toast } from '$lib/stores/index.js';
  import type { PlantTemplate, Garden } from '$lib/types.js';

  let plants: PlantTemplate[] = [];
  let garden: Garden | null = null;
  let selectedPlants: PlantTemplate[] = [];
  let viewYear = new Date().getFullYear();
  let creatingTaskKey = '';
  let creatingAllTasks = false;
  let loading = false;
  let loadError = '';
  let weather: DailyForecast[] = [];
  let requestedPlantSlug = '';

  $: gardenId = $settingsStore.activeGardenId;
  $: garden = $gardenStore.garden;

  onMount(async () => {
    loading = true;
    loadError = '';
    try {
      plants = await api.plants.list();
      if (gardenId && !garden) {
        try { garden = await api.gardens.get(gardenId); } catch {}
      }
      const lat = garden?.lat;
      const lng = garden?.lng;
      if (isFeatureEnabled('planner.weatherPrompts') && lat !== null && lat !== undefined && lng !== null && lng !== undefined) {
        const weatherSummary = await fetchWeatherSummary(lat, lng);
        weather = weatherSummary.daily;
      }
    } catch (error: unknown) {
      loadError = (error as Error).message;
      toast(`Failed to load calendar: ${(error as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  });

  $: requestedYear = Number($page.url.searchParams.get('year') ?? '0');
  $: if (requestedYear >= 2000 && requestedYear <= 2100 && viewYear !== requestedYear) {
    viewYear = requestedYear;
  }

  $: queryPlantSlug = ($page.url.searchParams.get('plant') ?? '').trim();
  $: if (queryPlantSlug && plants.length > 0 && requestedPlantSlug !== queryPlantSlug) {
    requestedPlantSlug = queryPlantSlug;
    const matched = plants.find((plant) => plant.slug === queryPlantSlug);
    if (matched && !selectedPlants.some((plant) => plant.id === matched.id)) {
      selectedPlants = [...selectedPlants, matched];
    }
  }

  // ── Date math ─────────────────────────────────────────────────────────────
  function addDays(date: Date, days: number): Date {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  }
  function addWeeks(date: Date, weeks: number): Date {
    return addDays(date, weeks * 7);
  }

  $: lastFrost = garden?.lastFrostDate ? new Date(garden.lastFrostDate) : null;
  $: firstFrost = garden?.firstFrostDate ? new Date(garden.firstFrostDate) : null;

  interface PlantWindow {
    plant: PlantTemplate;
    indoorStart: Date | null;
    transplantDate: Date | null;
    directSow: Date | null;
    harvestStart: Date | null;
    harvestEnd: Date | null;
  }

  function computeWindow(p: PlantTemplate, year: number): PlantWindow {
    const lf = lastFrost
      ? new Date(Date.UTC(year, lastFrost.getUTCMonth(), lastFrost.getUTCDate()))
      : null;

    let indoorStart: Date | null = null;
    let transplantDate: Date | null = null;
    let directSow: Date | null = null;

    if (lf) {
      if (p.indoorWeeksBefore) {
        indoorStart = addWeeks(lf, -p.indoorWeeksBefore);
      }
      const transplantBase = addWeeks(lf, p.transplantOffset ?? 0);
      if (p.indoorWeeksBefore) {
        transplantDate = transplantBase;
      } else {
        directSow = transplantBase;
      }
    }

    const sowDate = directSow ?? transplantDate ?? indoorStart;
    const harvestStart = sowDate && p.daysToMaturityMin
      ? addDays(sowDate, p.daysToMaturityMin)
      : null;
    const harvestEnd = sowDate && p.daysToMaturityMax
      ? addDays(sowDate, p.daysToMaturityMax)
      : null;

    return { plant: p, indoorStart, transplantDate, directSow, harvestStart, harvestEnd };
  }

  // ── Calendar grid ─────────────────────────────────────────────────────────
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  function dayOfYear(d: Date): number {
    const start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d.getTime() - start.getTime()) / 86400000);
  }

  function daysInYear(y: number): number {
    return ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 366 : 365;
  }

  function pct(d: Date | null, year: number): number | null {
    if (!d || d.getFullYear() !== year) return null;
    return (dayOfYear(d) / daysInYear(year)) * 100;
  }

  $: windows = selectedPlants.map(p => computeWindow(p, viewYear));
  $: collisions = detectCollisions(windows);

  interface Collision {
    type: 'overlap' | 'rotation' | 'family';
    message: string;
    severity: 'warning' | 'info';
  }

  function detectCollisions(wins: PlantWindow[]): Collision[] {
    const issues: Collision[] = [];

    // Check for overlapping harvest/sow windows
    for (let i = 0; i < wins.length; i++) {
      for (let j = i + 1; j < wins.length; j++) {
        const a = wins[i];
        const b = wins[j];

        const aStart = a.directSow ?? a.transplantDate ?? a.indoorStart;
        const bStart = b.directSow ?? b.transplantDate ?? b.indoorStart;
        const aHarvest = a.harvestEnd;
        const bHarvest = b.harvestEnd;

        if (aStart && bStart && aHarvest && bHarvest) {
          // Overlapping timeline
          if (
            (aStart <= bHarvest && bStart <= aHarvest) &&
            (aStart !== bStart || aHarvest !== bHarvest)
          ) {
            issues.push({
              type: 'overlap',
              message: `${a.plant.name} and ${b.plant.name} have overlapping timelines (may compete for space)`,
              severity: 'info',
            });
          }
        }

        // Crop family check
        if (a.plant.cropFamily === b.plant.cropFamily && a.plant.cropFamily !== '') {
          issues.push({
            type: 'family',
            message: `${a.plant.name} and ${b.plant.name} are in same family (${a.plant.cropFamily}) — consider rotation`,
            severity: 'warning',
          });
        }
      }
    }

    return issues;
  }

  let searchQ = '';
  $: filteredPlants = plants.filter(p =>
    !selectedPlants.find(s => s.id === p.id) &&
    p.name.toLowerCase().includes(searchQ.toLowerCase())
  );

  // Smart suggestions: plants that match garden zone and are in season
  $: smartSuggestions = plants.filter(p => {
    if (selectedPlants.find(s => s.id === p.id)) return false;
    if (!garden) return false;
    // Zone match
    const zoneMatch = p.usdaZones.includes(garden.usdaZone);
    if (!zoneMatch) return false;
    // Not recently planted
    const recentPlants = selectedPlants.map(sp => sp.cropFamily);
    const cropFamilyMatch = !recentPlants.includes(p.cropFamily);
    return cropFamilyMatch;
  }).slice(0, 5);

  function addPlant(p: PlantTemplate) {
    selectedPlants = [...selectedPlants, p];
  }

  function addTopMatches() {
    const picks = filteredPlants.slice(0, 6);
    if (picks.length === 0) {
      toast('No plants available to add', 'info');
      return;
    }
    selectedPlants = [...selectedPlants, ...picks];
    toast(`Added ${picks.length} plants to timeline`, 'success');
  }

  function removePlant(id: number) {
    selectedPlants = selectedPlants.filter(p => p.id !== id);
  }

  function frostPct(date: Date | null): number | null {
    return pct(date ? new Date(Date.UTC(viewYear, date.getUTCMonth(), date.getUTCDate())) : null, viewYear);
  }

  function formatDate(date: Date | null): string | null {
    if (!date) return null;
    return date.toISOString().slice(0, 10);
  }

  type PlannerEvent = 'indoor' | 'transplant' | 'direct_sow';

  function buildTaskPayload(window: PlantWindow, event: PlannerEvent) {
    const dueDate = event === 'indoor'
      ? formatDate(window.indoorStart)
      : event === 'transplant'
      ? formatDate(window.transplantDate)
      : formatDate(window.directSow);

    if (!dueDate) return null;

    const taskTitle = event === 'indoor'
      ? `Start ${window.plant.name} indoors`
      : event === 'transplant'
      ? `Transplant ${window.plant.name}`
      : `Direct sow ${window.plant.name}`;

    return {
      title: taskTitle,
      category: 'plant' as const,
      dueDate,
      priority: 2 as const,
      notes: `${window.plant.emoji} ${window.plant.name} from season planner (${viewYear})`,
      sourceType: 'calendar' as const,
      sourceRef: String(window.plant.id),
      sourceContextJson: JSON.stringify({
        plantTemplateId: window.plant.id,
        slug: window.plant.slug,
        event,
        year: viewYear,
      }),
    };
  }

  async function createCalendarTask(window: PlantWindow, event: PlannerEvent) {
    if (!gardenId) {
      toast('Select an active garden first', 'error');
      return;
    }

    const payload = buildTaskPayload(window, event);
    if (!payload) {
      toast('No date available for this event', 'error');
      return;
    }

    creatingTaskKey = `${window.plant.id}-${event}`;
    try {
      await api.tasks.create({
        gardenId,
        ...payload,
      });
      toast('Task created from calendar plan', 'success');
    } catch (error: unknown) {
      toast((error as Error).message, 'error');
    } finally {
      creatingTaskKey = '';
    }
  }

  async function createAllCalendarTasks() {
    if (!gardenId) {
      toast('Select an active garden first', 'error');
      return;
    }

    const payloads = windows.flatMap((window) => {
      const events: PlannerEvent[] = ['indoor', 'transplant', 'direct_sow'];
      return events
        .map((event) => buildTaskPayload(window, event))
        .filter((payload): payload is NonNullable<typeof payload> => Boolean(payload));
    });

    if (payloads.length === 0) {
      toast('No planner events are ready to convert into tasks', 'info');
      return;
    }

    creatingAllTasks = true;
    try {
      await api.tasks.bulkCreate(payloads.map((payload) => ({ ...payload, gardenId })));
      toast(`Created ${payloads.length} planner tasks`, 'success');
    } catch (error: unknown) {
      toast(`Failed to generate planner tasks: ${(error as Error).message}`, 'error');
    } finally {
      creatingAllTasks = false;
    }
  }

  $: lastFrostPct = frostPct(lastFrost);
  $: firstFrostPct = frostPct(firstFrost);
  $: pageState = toUiState(loading, loadError, plants.length);
  $: frostRiskDays = weather.filter((day) => day.frostRisk !== 'none').length;
</script>

<div class="page-header">
  <h1>Season Planner</h1>
  <div style="display:flex;align-items:center;gap:10px">
    <button class="btn btn-primary btn-sm" on:click={createAllCalendarTasks} disabled={creatingAllTasks || windows.length === 0}>
      {creatingAllTasks ? 'Generating...' : 'Generate tasks'}
    </button>
    <button class="btn btn-ghost btn-sm" on:click={() => viewYear--}>‹ {viewYear - 1}</button>
    <strong>{viewYear}</strong>
    <button class="btn btn-ghost btn-sm" on:click={() => viewYear++}>{viewYear + 1} ›</button>
  </div>
</div>

{#if pageState.loading}
  <div class="page-body">
    <UiStatePanel kind="loading" title="Loading season planner" message="Fetching plants and frost context." />
  </div>
{:else if pageState.error}
  <div class="page-body">
    <UiStatePanel kind="error" title="Calendar unavailable" message={pageState.error} />
  </div>
{:else if !lastFrost}
  <div class="page-body">
    <div class="card" style="max-width:500px">
      <h3>Set your frost dates</h3>
      <p style="color:var(--text-soft);margin:8px 0 12px">Frost dates are required for planting windows. Set them in <a href="/settings">Garden Settings</a>.</p>
    </div>
  </div>
{:else}
  <div class="calendar-layout page-body">
    <div class="card" style="margin-bottom:10px">
      <strong>Frost-aware prompt:</strong>
      {#if frostRiskDays > 0}
        {frostRiskDays} day(s) with frost risk in the next 7 days. Prioritize protection and defer tender transplants.
      {:else}
        No frost risk detected in the 7-day forecast for this location.
      {/if}
    </div>

    {#if collisions.length > 0}
      <div class="card collision-warning" style="margin-bottom:10px;border-left:4px solid var(--accent)">
        <strong>⚠ Planner intelligence alerts:</strong>
        <ul style="margin:8px 0 0;padding:0 0 0 20px;font-size:12.5px;color:var(--text-soft)">
          {#each collisions as c}
            <li>{c.message}</li>
          {/each}
        </ul>
        <small style="display:block;margin-top:6px">Review overlaps and crop families before generating tasks.</small>
      </div>
    {/if}

    <!-- Plant picker -->
    <div class="plant-picker">
      <div class="panel-heading">Add plants to timeline</div>
      <button class="btn btn-ghost btn-sm" style="margin-bottom:6px;justify-content:center" on:click={addTopMatches}>+ Add top matches</button>

      {#if smartSuggestions.length > 0}
        <div style="margin-bottom:12px">
          <div class="panel-heading" style="margin-bottom:6px;color:var(--accent)">✦ Smart suggestions</div>
          <div style="display:flex;flex-direction:column;gap:3px">
            {#each smartSuggestions as p (p.id)}
              <button class="picker-item suggestion-item" on:click={() => addPlant(p)}>
                <span>{p.emoji}</span> {p.name}
              </button>
            {/each}
          </div>
        </div>
        <div style="border-top:1px solid var(--border);margin:8px 0;padding:0"></div>
      {/if}

      <input bind:value={searchQ} placeholder="Search…" style="width:100%;margin-bottom:6px"/>
      <div class="picker-list">
        {#each filteredPlants.slice(0,30) as p (p.id)}
          <button class="picker-item" on:click={() => addPlant(p)}>
            <span>{p.emoji}</span> {p.name}
          </button>
        {/each}
      </div>
    </div>

    <!-- Timeline -->
    <div class="timeline-container">
      <!-- Month headers -->
      <div class="timeline-months">
        <div class="timeline-label-col"></div>
        {#each MONTHS as m}
          <div class="month-header">{m}</div>
        {/each}
      </div>

      <!-- Frost line -->
      <div class="frost-area">
        <div class="timeline-label-col"></div>
        <div class="month-bar-container">
          {#if lastFrostPct !== null}
            <div class="frost-line last-frost" style="left:{lastFrostPct}%"
              title="Last frost ~{lastFrost?.toLocaleDateString()}">
              <span>Last frost</span>
            </div>
          {/if}
          {#if firstFrostPct !== null}
            <div class="frost-line first-frost" style="left:{firstFrostPct}%"
              title="First frost ~{firstFrost?.toLocaleDateString()}">
              <span>First frost</span>
            </div>
          {/if}
        </div>
      </div>

      <!-- Plant rows -->
      {#each windows as w (w.plant.id)}
        <div class="plant-row-timeline">
          <div class="timeline-label-col">
            <span class="plant-emoji-sm">{w.plant.emoji}</span>
            <span class="plant-name-sm">{w.plant.name}</span>
            {#if w.indoorStart}
              <button class="event-task-btn" on:click={() => createCalendarTask(w, 'indoor')} disabled={creatingTaskKey === `${w.plant.id}-indoor`}>Indoor</button>
            {/if}
            {#if w.transplantDate}
              <button class="event-task-btn" on:click={() => createCalendarTask(w, 'transplant')} disabled={creatingTaskKey === `${w.plant.id}-transplant`}>Transplant</button>
            {/if}
            {#if w.directSow}
              <button class="event-task-btn" on:click={() => createCalendarTask(w, 'direct_sow')} disabled={creatingTaskKey === `${w.plant.id}-direct_sow`}>Sow</button>
            {/if}
            <button class="remove-btn" on:click={() => removePlant(w.plant.id)}>×</button>
          </div>
          <div class="timeline-bars">
            <!-- Indoor start window -->
            {#if w.indoorStart !== null && pct(w.indoorStart, viewYear) !== null}
              {@const s = pct(w.indoorStart, viewYear)!}
              <div class="bar bar-indoor" style="left:{s}%;width:6%" title="Start indoors">
                <span>Indoor</span>
              </div>
            {/if}
            <!-- Transplant / direct sow marker -->
            {#if w.transplantDate !== null && pct(w.transplantDate, viewYear) !== null}
              {@const s = pct(w.transplantDate, viewYear)!}
              <div class="bar bar-transplant" style="left:{s}%;width:2%" title="Transplant">⟶</div>
            {/if}
            {#if w.directSow !== null && pct(w.directSow, viewYear) !== null}
              {@const s = pct(w.directSow, viewYear)!}
              <div class="bar bar-directsow" style="left:{s}%;width:2%" title="Direct sow">⟶</div>
            {/if}
            <!-- Harvest window -->
            {#if w.harvestStart !== null && w.harvestEnd !== null}
              {@const hs = pct(w.harvestStart, viewYear)}
              {@const he = pct(w.harvestEnd, viewYear)}
              {#if hs !== null && he !== null}
                <div class="bar bar-harvest" style="left:{hs}%;width:{he - hs}%" title="Harvest window"></div>
              {/if}
            {/if}
          </div>
        </div>
      {:else}
        <div class="empty-timeline">
          Add plants from the list on the left to see their planting windows.
        </div>
      {/each}

      <!-- Legend -->
      <div class="legend">
        <span class="legend-item"><span class="legend-bar indoor"></span>Indoor start</span>
        <span class="legend-item"><span class="legend-bar harvest"></span>Harvest window</span>
        <span class="legend-item"><span class="legend-bar frost last"></span>Last frost</span>
        <span class="legend-item"><span class="legend-bar frost first"></span>First frost</span>
      </div>
    </div>
  </div>
{/if}

<style>
  .calendar-layout { display:flex;gap:16px;overflow:hidden; }
  .plant-picker { flex:0 0 210px;display:flex;flex-direction:column;overflow:hidden;background:var(--bg-raised);border-radius:var(--r3);padding:14px;box-shadow:var(--shadow-sm); }
  .picker-list { overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:3px; }
  .picker-item { text-align:left;padding:7px 10px;border-radius:var(--r);font-size:12px;background:transparent;border:1px solid transparent;cursor:pointer;transition:all var(--transition);font-weight:500; }
  .picker-item:hover { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-xs); }
  .picker-item.suggestion-item { background:rgba(157,181,163,0.08);border:1px solid rgba(157,181,163,0.2); }
  .picker-item.suggestion-item:hover { background:var(--accent);border-color:transparent; }
  .panel-heading { font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:var(--text-soft);margin-bottom:8px; }

  .timeline-container { flex:1;overflow-x:auto;display:flex;flex-direction:column;gap:0;min-width:0;background:var(--bg-raised);border-radius:var(--r3);padding:16px;box-shadow:var(--shadow-sm); }
  .timeline-months { display:flex;border-bottom:2px solid var(--border-strong);margin-bottom:6px; }
  .timeline-label-col { flex:0 0 160px;flex-shrink:0;padding:0 8px; }
  .month-header { flex:1;text-align:center;font-size:11px;font-weight:700;color:var(--text-soft);padding:6px 0; }

  .frost-area { display:flex;height:26px;position:relative;margin-bottom:4px; }
  .month-bar-container { flex:1;position:relative;border-bottom:1px dashed var(--border); }

  .frost-line { position:absolute;top:0;height:100%;width:2px;z-index:5; }
  .frost-line span { position:absolute;top:-1px;font-size:9px;font-weight:700;white-space:nowrap;transform:translateX(-50%); }
  .last-frost  { background:rgba(90,150,210,0.7); }
  .last-frost span { color:#3a6e8c; }
  .first-frost { background:rgba(90,150,210,0.7); }
  .first-frost span { color:#3a6e8c; }

  .plant-row-timeline { display:flex;align-items:center;height:38px;border-bottom:1px solid var(--border);transition:background var(--transition); }
  .plant-row-timeline:hover { background:rgba(157,181,163,0.1); }
  .timeline-label-col { display:flex;align-items:center;gap:6px;padding:0 8px;overflow:hidden; }
  .plant-emoji-sm { font-size:17px;flex-shrink:0; }
  .plant-name-sm { font-size:12.5px;font-weight:500;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
  .event-task-btn { border:1px solid var(--border);background:rgba(255,255,255,0.45);color:var(--text-soft);border-radius:999px;font-size:10px;line-height:1;padding:5px 8px;cursor:pointer; }
  .event-task-btn:hover { border-color:var(--accent);color:var(--accent); }
  .remove-btn { background:none;border:none;cursor:pointer;color:var(--text-soft);font-size:16px;opacity:0;transition:all var(--transition);flex-shrink:0;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center; }
  .plant-row-timeline:hover .remove-btn { opacity:1; }
  .remove-btn:hover { background:var(--danger);color:#fff; }

  .timeline-bars { flex:1;position:relative;height:100%; }
  .bar {
    position:absolute;top:50%;transform:translateY(-50%);
    border-radius:var(--r);font-size:10px;font-weight:600;
    display:flex;align-items:center;justify-content:center;
    white-space:nowrap;overflow:hidden;color:#fff;
    min-width:4px;
  }
  .bar-indoor    { background:rgba(100,80,160,0.8);min-width:40px;box-shadow:var(--shadow-xs); }
  .bar-harvest   { background:rgba(192,120,32,0.7);min-height:14px;box-shadow:var(--shadow-xs); }
  .bar-transplant { background:var(--leaf);font-size:14px; }
  .bar-directsow  { background:var(--moss);font-size:14px; }

  .empty-timeline { padding:48px 32px;text-align:center;color:var(--text-soft);font-size:14px; }

  .legend { display:flex;gap:18px;padding:14px 10px;border-top:1px solid var(--border);margin-top:auto;flex-wrap:wrap; }
  .legend-item { display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-soft);font-weight:500; }
  .legend-bar { width:24px;height:10px;border-radius:3px; }
  .legend-bar.indoor  { background:rgba(100,80,160,0.8); }
  .legend-bar.harvest { background:rgba(192,120,32,0.7); }
  .legend-bar.frost   { width:2px;height:14px; }
  .legend-bar.frost.last,.legend-bar.frost.first { background:rgba(90,150,210,0.7); }
</style>
