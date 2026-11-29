<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import { buildVarietyPivotRows } from '$lib/varieties/pivot.js';
  import type { PlantTemplate, Planting, SeedListing, Variety } from '$lib/types.js';

  let loading = false;
  let search = '';
  let plantFilter = '';
  let showImport = false;
  let mergeExisting = true;
  let importJson = '[\n  {"name":"Brandywine","slug":"brandywine","plantTemplateId":1,"synonyms":["Brandywine Pink"]}\n]';

  let varieties: Variety[] = [];
  let plants: PlantTemplate[] = [];
  let listings: SeedListing[] = [];
  let plantings: Planting[] = [];

  $: gardenId = $settingsStore.activeGardenId;

  onMount(async () => {
    await loadPivot();
  });

  $: if (gardenId) {
    void loadPivot();
  }

  async function loadPivot() {
    if (!gardenId) return;
    loading = true;
    try {
      [varieties, plants, listings, plantings] = await Promise.all([
        api.varieties.list(),
        api.plants.list(),
        api.seedListings.list(),
        api.gardens.plantings.list(gardenId),
      ]);
    } catch (err: unknown) {
      toast(`Failed to load variety pivot: ${(err as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  }

  async function runImport() {
    try {
      const parsed = JSON.parse(importJson);
      const rows = Array.isArray(parsed) ? parsed : [];
      if (rows.length === 0) {
        toast('Import payload must be a non-empty JSON array.', 'error');
        return;
      }

      const result = await api.varieties.import({ rows, mergeExisting });
      await loadPivot();
      toast(`Import complete: +${result.created} created, ${result.updated} updated, ${result.skipped} skipped`, 'success');
      if (result.errors.length > 0) {
        toast(`Import warnings: ${result.errors.length} row error(s).`, 'info');
      }
      showImport = false;
    } catch (err: unknown) {
      toast(`Import failed: ${(err as Error).message}`, 'error');
    }
  }

  function plantNameFor(variety: Variety) {
    return plants.find((plant) => plant.id === variety.plantTemplateId)?.name ?? 'Unknown plant';
  }

  $: pivotRows = buildVarietyPivotRows(varieties, listings, plantings)
    .filter((row) => {
      if (plantFilter && String(row.variety.plantTemplateId ?? '') !== plantFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return row.variety.name.toLowerCase().includes(q) || plantNameFor(row.variety).toLowerCase().includes(q);
    })
    .sort((a, b) => a.variety.name.localeCompare(b.variety.name));

  $: plantOptions = Array.from(
    new Map(varieties
      .filter((v) => v.plantTemplateId != null)
      .map((v) => [String(v.plantTemplateId), plantNameFor(v)])),
  );
</script>

<div class="page-header">
  <h1>Varieties Pivot</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-ghost btn-sm" on:click={() => (showImport = !showImport)}>{showImport ? 'Close import' : 'Import varieties'}</button>
    <button class="btn btn-ghost btn-sm" on:click={loadPivot}>Refresh</button>
  </div>
</div>

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  {#if showImport}
    <div class="empty-state" style="padding:14px">
      <h3 style="margin:0 0 8px 0">Variety import</h3>
      <p style="margin:0 0 8px 0">Paste a JSON array of variety rows. Existing rows can be merged by slug/name.</p>
      <textarea bind:value={importJson} rows="8" style="width:100%;font-family:monospace;font-size:12px"></textarea>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
        <label style="display:flex;gap:6px;align-items:center;font-size:12px">
          <input type="checkbox" bind:checked={mergeExisting} /> Merge existing rows
        </label>
        <button class="btn btn-primary btn-sm" on:click={runImport}>Run import</button>
      </div>
    </div>
  {/if}

  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
    <input bind:value={search} placeholder="Search variety or plant..." style="flex:1;max-width:320px" />
    <select bind:value={plantFilter}>
      <option value="">All plants</option>
      {#each plantOptions as [id, name]}
        <option value={id}>{name}</option>
      {/each}
    </select>
    <a class="btn btn-ghost btn-sm" href="/seeds">Open seed catalog</a>
    <a class="btn btn-ghost btn-sm" href="/tasks">Open operations</a>
  </div>

  {#if loading}
    <div class="empty-state">Loading variety pivot...</div>
  {:else if pivotRows.length === 0}
    <div class="empty-state">No varieties found for current filters.</div>
  {:else}
    <div class="pivot-grid">
      {#each pivotRows as row (row.variety.id)}
        <article class="pivot-card" class:is-high={row.risk === 'high'} class:is-watch={row.risk === 'watch'}>
          <div class="pivot-head">
            <strong>{row.variety.name}</strong>
            <span class="risk-pill">{row.risk}</span>
          </div>
          <div class="pivot-meta">Plant: {plantNameFor(row.variety)}</div>
          <div class="pivot-meta">Active plantings: {row.activePlantings}</div>
          <div class="pivot-meta">Seed listings: {row.listingCount}</div>
          <p class="pivot-hint">{row.reorderHint}</p>
        </article>
      {/each}
    </div>
  {/if}
</div>

<style>
  .empty-state {
    padding: 32px;
    border: 1px solid var(--border);
    border-radius: var(--r2);
    background: var(--bg-raised);
    color: var(--text-soft);
  }
  .pivot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 10px;
  }
  .pivot-card {
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--bg-raised);
    padding: 12px;
    display: grid;
    gap: 6px;
  }
  .pivot-card.is-watch {
    border-color: rgba(180, 140, 48, 0.35);
    background: linear-gradient(180deg, rgba(180, 140, 48, 0.08), transparent 55%), var(--bg-raised);
  }
  .pivot-card.is-high {
    border-color: rgba(172, 94, 85, 0.42);
    background: linear-gradient(180deg, rgba(172, 94, 85, 0.12), transparent 55%), var(--bg-raised);
  }
  .pivot-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .risk-pill {
    font-size: 11px;
    text-transform: uppercase;
    border-radius: 999px;
    border: 1px solid var(--border);
    padding: 2px 8px;
  }
  .pivot-meta {
    font-size: 12px;
    color: var(--text-soft);
  }
  .pivot-hint {
    margin: 4px 0 0 0;
    font-size: 12px;
    line-height: 1.45;
  }
</style>
