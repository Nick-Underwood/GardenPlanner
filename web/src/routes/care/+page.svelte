<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import PlantCareModal from '$lib/components/PlantCareModal.svelte';
  import WidgetPeekModal from '$lib/components/WidgetPeekModal.svelte';
  import type { CareSchedule, PlantTemplate } from '$lib/types.js';

  let schedules: CareSchedule[] = [];
  let filterMonth: number = new Date().getMonth() + 1;
  let filterType = '';
  let activeView: 'month' | 'all' = 'month';
  let selectedPlant: PlantTemplate | null = null;
  let showCareModal = false;
  let deepLinkedPlantId: number | null = null;
  let peekCare: CareSchedule | null = null;

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const CARE_TYPES = ['prune','fertilize','spray','mulch','divide','other'];
  const CARE_ICONS: Record<string, string> = { prune:'✂',fertilize:'⊕',spray:'≋',mulch:'▬',divide:'÷',other:'·' };

  onMount(async () => {
    schedules = await api.care.list();
  });

  $: requestedMonth = Number($page.url.searchParams.get('month') ?? '0');
  $: if (requestedMonth >= 1 && requestedMonth <= 12 && filterMonth !== requestedMonth) {
    filterMonth = requestedMonth;
    activeView = 'month';
  }

  $: requestedPlantId = Number($page.url.searchParams.get('plantTemplateId') ?? '0');
  $: if (requestedPlantId > 0 && requestedPlantId !== deepLinkedPlantId && schedules.length > 0) {
    deepLinkedPlantId = requestedPlantId;
    openPlantCare(requestedPlantId);
  }

  async function openPlantCare(plantId: number | null) {
    if (!plantId) return;
    selectedPlant = await api.plants.get(plantId);
    showCareModal = true;
  }

  function openCarePeek(task: CareSchedule) {
    peekCare = task;
  }

  function closeCarePeek() {
    peekCare = null;
  }

  $: filtered = schedules.filter(c => {
    if (activeView === 'month' && c.month !== filterMonth) return false;
    if (filterType && c.careType !== filterType) return false;
    return true;
  });

  // Group by plant for month view
  $: grouped = filtered.reduce((acc, c) => {
    const key = c.plantTemplateId ?? 0;
    if (!acc.has(key)) acc.set(key, []);
    acc.get(key)!.push(c);
    return acc;
  }, new Map<number, CareSchedule[]>());

  function plantName(c: CareSchedule) {
    return c.plant ? `${c.plant.emoji} ${c.plant.name}` : 'Unknown plant';
  }

  const monthColor: Record<number, string> = {
    1:'#a8c4e0',2:'#b0c8e8',3:'#90c880',4:'#60b860',5:'#40a840',
    6:'#c8d840',7:'#e8c030',8:'#e09020',9:'#c07020',10:'#a05020',
    11:'#806040',12:'#90a8c0',
  };
</script>

<div class="page-header">
  <h1>Plant & Tree Care Schedules</h1>
</div>

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  <!-- View switcher + filters -->
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
    <button class="filter-chip" class:is-active={activeView==='month'} on:click={() => activeView='month'}>By month</button>
    <button class="filter-chip" class:is-active={activeView==='all'} on:click={() => activeView='all'}>All tasks</button>
    <span style="width:1px;height:20px;background:var(--border);margin:0 4px"></span>
    {#each CARE_TYPES as t}
      <button class="filter-chip" class:is-active={filterType===t}
        on:click={() => filterType = filterType === t ? '' : t}>
        {CARE_ICONS[t]} {t}
      </button>
    {/each}
  </div>

  <!-- Month selector for month view -->
  {#if activeView === 'month'}
    <div class="month-selector">
      {#each MONTHS as m, i}
        <button
          class="month-btn"
          class:is-active={filterMonth === i + 1}
          style="--mcolor:{monthColor[i + 1]}"
          on:click={() => filterMonth = i + 1}
        >{m}</button>
      {/each}
    </div>

    <h2 style="font-size:18px">{MONTHS[filterMonth - 1]} Care Tasks</h2>
  {/if}

  <!-- Care task cards -->
  {#if filtered.length === 0}
    <div class="empty-state card">
      <h3>Nothing to show</h3>
      <p>
        {activeView === 'month'
          ? `No care tasks found for ${MONTHS[filterMonth - 1]}. Built-in schedules cover apple, pear, peach, blueberry, raspberry, blackberry, strawberry, elderberry, fig, grape, rosemary, mint, and thyme.`
          : 'No care schedules match the current filter.'}
      </p>
    </div>
  {:else if activeView === 'month'}
    <div class="care-cards">
      {#each Array.from(grouped.entries()) as [plantId, tasks]}
        <div class="plant-care-group card">
          <button class="plant-care-header" on:click={() => openPlantCare(tasks[0].plantTemplateId ?? null)}>
            {#if tasks[0].plant}
              <span class="care-plant-emoji">{tasks[0].plant.emoji}</span>
              <div>
                <strong>{tasks[0].plant.name}</strong>
                <span class="badge" style="margin-left:6px">
                  {tasks[0].plant.isPerennial ? 'Perennial' : tasks[0].plant.category}
                </span>
              </div>
            {:else}
              <span>Unknown plant</span>
            {/if}
            <span style="margin-left:auto;font-size:12px;color:var(--muted)">View care guide →</span>
          </button>
          {#each tasks as task}
            <div class="care-task">
              <span class="care-icon">{CARE_ICONS[task.careType]}</span>
              <div class="care-detail">
                <strong>{task.title}</strong>
                {#if task.instructions}
                  <p>{task.instructions}</p>
                {/if}
              </div>
              <div class="care-actions">
                <button class="text-action" on:click={() => openCarePeek(task)}>Peek</button>
                <span class="badge">{task.careType}</span>
              </div>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  {:else}
    <!-- All view: annual calendar matrix -->
    <div class="annual-matrix">
      <table>
        <thead>
          <tr>
            <th>Plant</th>
            {#each MONTHS as m}<th>{m}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each Array.from(new Map(schedules.map(s => [s.plantTemplateId, s])).values()) as sample}
            {@const plantTasks = schedules.filter(s => s.plantTemplateId === sample.plantTemplateId)}
            <tr>
              <td>
                {#if sample.plant}
                  {sample.plant.emoji} {sample.plant.name}
                {:else}Unknown{/if}
              </td>
              {#each Array(12) as _, mi}
                {@const monthTasks = plantTasks.filter(t => t.month === mi + 1)}
                <td>
                  {#each monthTasks as t}
                    <span class="matrix-dot" title="{t.title}" style="background:{monthColor[mi + 1]}">{CARE_ICONS[t.careType]}</span>
                  {/each}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<PlantCareModal plant={selectedPlant} bind:open={showCareModal} />

<WidgetPeekModal
  open={Boolean(peekCare)}
  title={peekCare?.title ?? ''}
  subtitle="Care quick view"
  on:close={closeCarePeek}
>
  {#if peekCare}
    <div class="peek-line"><strong>Plant</strong><span>{plantName(peekCare)}</span></div>
    <div class="peek-line"><strong>Month</strong><span>{MONTHS[peekCare.month - 1]}</span></div>
    <div class="peek-line"><strong>Type</strong><span>{peekCare.careType}</span></div>
    <div class="peek-notes">
      <strong>Instructions</strong>
      <p>{peekCare.instructions || 'No additional instructions provided.'}</p>
    </div>
  {/if}
  <div slot="footer">
    {#if peekCare}
      <button class="btn btn-ghost btn-sm" on:click={closeCarePeek}>Close</button>
      {#if peekCare.plantTemplateId}
        <button class="btn btn-ghost btn-sm" on:click={() => openPlantCare(peekCare?.plantTemplateId ?? null)}>Open care guide</button>
      {/if}
      <a class="btn btn-primary btn-sm" href="/today">Use in today</a>
    {/if}
  </div>
</WidgetPeekModal>

<style>
  .filter-chip { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:600;border:1px solid var(--border-strong);background:var(--bg-raised);color:var(--text);cursor:pointer;transition:all var(--transition);box-shadow:var(--shadow-xs); }
  .filter-chip:hover { background:var(--paper);box-shadow:var(--shadow-sm); }
  .filter-chip.is-active { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-sm); }

  .month-selector { display:flex;gap:5px;flex-wrap:wrap; }
  .month-btn {
    padding:7px 14px;border-radius:var(--r2);font-size:12px;font-weight:600;
    border:1px solid var(--border-strong);background:var(--bg-raised);color:var(--text);cursor:pointer;
    transition:all var(--transition);box-shadow:var(--shadow-xs);
  }
  .month-btn:hover { box-shadow:var(--shadow-sm);background:var(--paper); }
  .month-btn.is-active { background:var(--mcolor);color:var(--soil);border-color:transparent;box-shadow:var(--shadow-sm);font-weight:700; }

  .care-cards { display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px; }
  .plant-care-group { padding:18px; }
  .plant-care-group:hover { box-shadow:var(--shadow-md); }
  .plant-care-header { 
    display:flex;align-items:center;gap:12px;margin-bottom:12px;padding:12px;
    border-bottom:none;border-radius:var(--r2);
    background:none;border:1px solid var(--border);
    color:var(--text);cursor:pointer;
    transition:all var(--transition);
    width:100%;text-align:left;
  }
  .plant-care-header:hover {
    background:var(--bg-raised);border-color:var(--accent);box-shadow:var(--shadow-sm);
  }
  .care-plant-emoji { font-size:32px; }

  .care-task { display:flex;align-items:flex-start;gap:12px;padding:10px 0;border-top:1px solid var(--border); }
  .care-icon { font-size:20px;flex-shrink:0;margin-top:1px; }
  .care-detail { flex:1;min-width:0; }
  .care-detail strong { display:block;font-size:13.5px;font-weight:600; }
  .care-detail p { font-size:12.5px;color:var(--text-soft);margin:4px 0 0;line-height:1.55; }
  .care-actions { display:flex;flex-direction:column;align-items:end;gap:8px; }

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

  .annual-matrix { overflow-x:auto;background:var(--bg-raised);border-radius:var(--r3);box-shadow:var(--shadow-sm);border:1px solid var(--border); }
  table { width:100%;border-collapse:collapse;font-size:12px; }
  th { padding:8px 10px;border-bottom:2px solid var(--border-strong);font-size:10.5px;font-weight:700;text-transform:uppercase;color:var(--text-soft);text-align:center;letter-spacing:0.04em; }
  th:first-child { text-align:left; }
  td { padding:8px 10px;border-bottom:1px solid var(--border);text-align:center; }
  td:first-child { text-align:left;font-weight:500; }
  tr:hover td { background:rgba(0,0,0,0.015); }
  .matrix-dot { display:inline-block;width:22px;height:22px;border-radius:50%;font-size:11px;line-height:22px;text-align:center;cursor:default;transition:transform var(--transition); }
  .matrix-dot:hover { transform:scale(1.25); }

  .empty-state { padding:48px 32px;text-align:center; }
  .empty-state h3 { margin-bottom:10px;font-size:18px; }
  .empty-state p { color:var(--text-soft);font-size:13.5px;max-width:480px;margin:0 auto;line-height:1.6; }
</style>
