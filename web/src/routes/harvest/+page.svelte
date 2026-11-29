<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import type { HarvestEntry, PlantTemplate, Variety } from '$lib/types.js';

  let entries: HarvestEntry[] = [];
  let plants: PlantTemplate[] = [];
  let stats: { totalEntries: number; byPlant: Array<{ plantTemplateId: number; name: string; emoji: string; totalLb: number; count: number; avgQuality: number }> } | null = null;
  let showAddForm = false;
  let activeView: 'log' | 'stats' = 'log';
  let filterFrom = '';
  let filterTo = '';
  let filterVarietyId = '';
  let varieties: Variety[] = [];

  let newEntry = {
    harvestDate: new Date().toISOString().slice(0, 10),
    plantTemplateId: null as number | null,
    quantityValue: '',
    quantityUnit: 'lb',
    quality: 3,
    notes: '',
  };

  $: gardenId = $settingsStore.activeGardenId;

  onMount(async () => {
    if (gardenId) {
      [entries, plants, varieties] = await Promise.all([
        api.harvest.list({ gardenId, varietyId: filterVarietyId ? Number(filterVarietyId) : undefined }),
        api.plants.list(),
        api.varieties.list(),
      ]);
      stats = await api.harvest.stats();
    }
  });

  $: if (gardenId) {
    void reloadHarvest();
  }

  async function reloadHarvest() {
      if (!gardenId) return;
    entries = await api.harvest.list({
      gardenId,
      varietyId: filterVarietyId ? Number(filterVarietyId) : undefined,
    });
  }

  async function addEntry() {
    if (!gardenId || !newEntry.quantityValue) return;
    const created = await api.harvest.create({
      gardenId,
      plantTemplateId: newEntry.plantTemplateId ?? undefined,
      harvestDate: newEntry.harvestDate,
      quantityValue: parseFloat(newEntry.quantityValue),
      quantityUnit: newEntry.quantityUnit,
      quality: newEntry.quality as 1|2|3|4|5,
      notes: newEntry.notes,
    });
    entries = [created, ...entries];
    stats = await api.harvest.stats();
    showAddForm = false;
    newEntry = { harvestDate: new Date().toISOString().slice(0, 10), plantTemplateId: null, quantityValue: '', quantityUnit: 'lb', quality: 3, notes: '' };
    toast('Harvest logged', 'success');
  }

  async function deleteEntry(id: number) {
    await api.harvest.delete(id);
    entries = entries.filter(e => e.id !== id);
    stats = await api.harvest.stats();
  }

  function qualityStars(q: number) { return '★'.repeat(q) + '☆'.repeat(5 - q); }

  $: filtered = entries.filter(e => {
    if (filterFrom && e.harvestDate < filterFrom) return false;
    if (filterTo && e.harvestDate > filterTo) return false;
    return true;
  });

  function exportCsv() {
    const rows = [['Date','Plant','Quantity','Unit','Quality','Notes']];
    for (const e of entries) {
      rows.push([e.harvestDate, e.plant?.name ?? '', String(e.quantityValue), e.quantityUnit, String(e.quality), e.notes]);
    }
    const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'harvest.csv'; a.click();
    URL.revokeObjectURL(url);
  }
</script>

<div class="page-header">
  <h1>Harvest Log</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-ghost btn-sm" on:click={exportCsv}>Export CSV</button>
    <button class="btn btn-primary" on:click={() => showAddForm = !showAddForm}>+ Log harvest</button>
  </div>
</div>

{#if showAddForm}
  <div class="card" style="margin: 0 20px 12px">
    <div style="display:grid;grid-template-columns:160px 1fr 100px 100px 140px;gap:8px;align-items:end">
      <div><span class="label">Date</span><input type="date" bind:value={newEntry.harvestDate} style="width:100%"/></div>
      <div><span class="label">Plant</span>
        <select bind:value={newEntry.plantTemplateId} style="width:100%">
          <option value={null}>— Select plant —</option>
          {#each plants as p}<option value={p.id}>{p.emoji} {p.name}</option>{/each}
        </select>
      </div>
      <div><span class="label">Amount</span><input type="number" step="0.1" bind:value={newEntry.quantityValue} style="width:100%"/></div>
      <div><span class="label">Unit</span>
        <select bind:value={newEntry.quantityUnit} style="width:100%">
          {#each ['lb','oz','kg','g','count','bunch','basket'] as u}<option value={u}>{u}</option>{/each}
        </select>
      </div>
      <div><span class="label">Quality (1–5)</span>
        <select bind:value={newEntry.quality} style="width:100%">
          {#each [1,2,3,4,5] as q}<option value={q}>{qualityStars(q)}</option>{/each}
        </select>
      </div>
    </div>
    <div style="margin-top:8px"><span class="label">Notes</span><input bind:value={newEntry.notes} style="width:100%"/></div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn btn-primary" on:click={addEntry} disabled={!newEntry.quantityValue}>Log harvest</button>
      <button class="btn btn-ghost" on:click={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  <div style="display:flex;gap:8px;align-items:center">
    <button class="filter-chip" class:is-active={activeView==='log'} on:click={() => activeView='log'}>Log</button>
    <button class="filter-chip" class:is-active={activeView==='stats'} on:click={() => activeView='stats'}>Stats</button>
    {#if activeView === 'log'}
      <select bind:value={filterVarietyId} on:change={reloadHarvest} style="margin-left:auto;max-width:280px">
        <option value="">All varieties</option>
        {#each varieties as variety}
          <option value={variety.id}>{variety.name}</option>
        {/each}
      </select>
      <input type="date" bind:value={filterFrom} />
      <span style="font-size:13px;color:var(--text-soft)">to</span>
      <input type="date" bind:value={filterTo}/>
    {/if}
  </div>

  {#if activeView === 'log'}
    <div class="harvest-list">
      {#each filtered as entry (entry.id)}
        <div class="harvest-row">
          <div class="harvest-date">{entry.harvestDate}</div>
          {#if entry.plant}
            <span class="harvest-emoji">{entry.plant.emoji}</span>
            <div class="harvest-plant">{entry.plant.name}</div>
          {:else}
            <span class="harvest-emoji">🌾</span>
            <div class="harvest-plant" style="color:var(--text-soft)">Unknown</div>
          {/if}
          <div class="harvest-qty">{entry.quantityValue} {entry.quantityUnit}</div>
          <div class="harvest-quality" title="Quality {entry.quality}/5">{qualityStars(entry.quality)}</div>
          {#if entry.notes}<div class="harvest-notes">{entry.notes}</div>{/if}
          <button class="delete-btn" on:click={() => deleteEntry(entry.id)}>×</button>
        </div>
      {:else}
        <div class="empty-state">No harvest entries yet. Start logging your harvests!</div>
      {/each}
    </div>

  {:else if stats}
    <div class="stats-grid">
      <div class="stat-card card"><div class="stat-num">{stats.totalEntries}</div><div class="stat-label">Total entries</div></div>
      <div class="stat-card card"><div class="stat-num">{stats.byPlant.length}</div><div class="stat-label">Plants harvested</div></div>
      {#if stats.byPlant.length > 0}
        <div class="stat-card card">
          <div class="stat-num">{stats.byPlant[0].emoji ?? '🌾'} {stats.byPlant[0].name}</div>
          <div class="stat-label">Top yield — {stats.byPlant[0].totalLb.toFixed(1)} lb</div>
        </div>
      {/if}
    </div>

    <div class="yield-table">
      <table>
        <thead><tr><th>Plant</th><th>Harvests</th><th>Total (lb)</th><th>Avg quality</th></tr></thead>
        <tbody>
          {#each stats.byPlant as row}
            <tr>
              <td>{row.emoji} {row.name}</td>
              <td>{row.count}</td>
              <td>{row.totalLb.toFixed(2)}</td>
              <td>{qualityStars(Math.round(row.avgQuality))}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<style>
  .filter-chip { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:600;border:1px solid var(--border);background:rgba(255,255,255,0.48);color:var(--text);cursor:pointer;transition:all var(--transition);box-shadow:var(--shadow-xs);backdrop-filter:blur(6px); }
  .filter-chip:hover { background:rgba(255,255,255,0.72);border-color:var(--border-strong);box-shadow:var(--shadow-sm);transform:translateY(-1px); }
  .filter-chip.is-active { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-sm); }

  .harvest-list { display:flex;flex-direction:column;gap:8px; }
  .harvest-row {
    display:flex;align-items:center;gap:12px;
    padding:13px 16px;border-radius:18px;
    background: linear-gradient(180deg, rgba(255,255,255,0.28), transparent 56%), var(--bg-raised);
    border:1px solid var(--border);
    box-shadow:var(--shadow-xs);transition:all var(--transition);
  }
  .harvest-row:hover { box-shadow:var(--shadow-md);border-color:var(--border-strong);transform:translateY(-1px); }
  .harvest-date { font-size:12px;color:var(--text-soft);min-width:90px;font-family:monospace; }
  .harvest-emoji { font-size:22px;flex-shrink:0; }
  .harvest-plant { flex:1;font-size:13.5px;font-weight:500; }
  .harvest-qty { font-size:13.5px;font-weight:700;color:var(--harvest); }
  .harvest-quality { font-size:14px;color:#d4a832;letter-spacing:1px; }
  .harvest-notes { font-size:11px;color:var(--text-soft);flex:1; }
  .delete-btn { width:28px;height:28px;border-radius:50%;background:none;border:none;cursor:pointer;color:var(--text-soft);font-size:18px;opacity:0;transition:all var(--transition); }
  .harvest-row:hover .delete-btn { opacity:1; }
  .delete-btn:hover { background:var(--danger);color:#fff; }

  .stats-grid { display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px; }
  .stat-card { text-align:center;padding:24px 20px;transition:transform var(--transition),box-shadow var(--transition); }
  .stat-card:hover { transform:translateY(-2px);box-shadow:var(--shadow-md); }
  .stat-num { font-size:30px;font-weight:700;color:var(--accent); }
  .stat-label { font-size:12px;color:var(--text-soft);margin-top:6px;font-weight:500; }

  .yield-table { overflow-x:auto;background:var(--bg-raised);border-radius:var(--r3);box-shadow:var(--shadow-sm);border:1px solid var(--border); }
  table { width:100%;border-collapse:collapse;font-size:13px; }
  th { text-align:left;padding:10px 14px;border-bottom:2px solid var(--border-strong);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-soft); }
  td { padding:10px 14px;border-bottom:1px solid var(--border); }
  tr:hover td { background:rgba(0,0,0,0.015); }
  .empty-state { text-align:center;color:var(--text-soft);padding:48px 32px;font-size:14px; }
</style>
