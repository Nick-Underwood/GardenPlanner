<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import type { GardenCell, PlantTemplate, IrrigationZone } from '../types.js';
  import { TERRAIN_CONFIG, CROP_FAMILY_CONFIG } from '../types.js';

  export let cell: GardenCell | null = null;
  export let plants: PlantTemplate[] = [];
  export let irrigationZones: IrrigationZone[] = [];

  const dispatch = createEventDispatcher<{
    change: { row: number; col: number; patch: Partial<GardenCell> };
    addObservation: { cell: GardenCell };
    logHarvest: { cell: GardenCell };
  }>();

  let activeTab: 'base' | 'water' | 'structure' | 'history' = 'base';

  function update(patch: Partial<GardenCell>) {
    if (!cell) return;
    dispatch('change', { row: cell.row, col: cell.col, patch });
  }

  function findPlant(id: number | null | undefined): PlantTemplate | undefined {
    return plants.find(p => p.id === id);
  }

  $: linkedPlant = cell?.currentPlanting?.plantTemplateId
    ? findPlant(cell.currentPlanting.plantTemplateId)
    : null;
  $: linkedZone = irrigationZones.find(z => z.id === cell?.irrigationZoneId);
  $: colLabel = (() => {
    if (!cell) return '';
    let c = cell.col, s = '';
    do { s = String.fromCharCode(65 + c % 26) + s; c = Math.floor(c / 26) - 1; } while (c >= 0);
    return s;
  })();

  const terrainOptions = Object.entries(TERRAIN_CONFIG).map(([value, cfg]) => ({ value, label: cfg.label }));
  const cropFamilyOptions = [
    { value: '', label: '— None —' },
    ...Object.entries(CROP_FAMILY_CONFIG).filter(([k]) => k).map(([v, c]) => ({ value: v, label: c.label })),
  ];
</script>

<aside class="inspector" class:is-empty={!cell} aria-label="Cell inspector">
  {#if !cell}
    <div class="inspector-empty">
      <p class="inspector-empty-text">Click a cell to inspect it</p>
    </div>
  {:else}
    <!-- ── Header ──────────────────────────────────────────────────────── -->
    <div class="inspector-header">
      <div class="cell-coord">{colLabel}{cell.row + 1}</div>
      <div class="cell-terrain" style="background:{TERRAIN_CONFIG[cell.terrainType]?.color}">
        {TERRAIN_CONFIG[cell.terrainType]?.label ?? cell.terrainType}
      </div>
      {#if cell.elevationLevel > 0}
        <div class="elevation-badge">↑ {cell.elevationLevel}</div>
      {/if}
    </div>

    <!-- Linked plant info -->
    {#if linkedPlant}
      <div class="plant-banner">
        <span class="plant-emoji">{linkedPlant.emoji}</span>
        <div class="plant-info">
          <strong>{linkedPlant.name}</strong>
          <span>{linkedPlant.daysToMaturityMin}–{linkedPlant.daysToMaturityMax} days</span>
        </div>
        <div class="plant-status">{cell.currentPlanting?.status ?? ''}</div>
      </div>
    {/if}

    <!-- ── Tabs ────────────────────────────────────────────────────────── -->
    <div class="inspector-tabs" role="tablist">
      {#each ['base','water','structure','history'] as tab}
        <button
          class="inspector-tab"
          class:is-active={activeTab === tab}
          role="tab"
          aria-selected={activeTab === tab}
          on:click={() => activeTab = tab as typeof activeTab}
        >{tab.charAt(0).toUpperCase() + tab.slice(1)}</button>
      {/each}
    </div>

    <div class="inspector-body" role="tabpanel">
      <!-- ── Base tab ──────────────────────────────────────────────────── -->
      {#if activeTab === 'base'}
        <label class="label" for="cell-terrain">Terrain</label>
        <select id="cell-terrain" value={cell.terrainType}
          on:change={e => update({ terrainType: (e.target as HTMLSelectElement).value as GardenCell['terrainType'] })}>
          {#each terrainOptions as opt}
            <option value={opt.value}>{opt.label}</option>
          {/each}
        </select>

        <label class="label" for="cell-sun">Sun exposure</label>
        <select id="cell-sun" value={cell.sunExposure}
          on:change={e => update({ sunExposure: (e.target as HTMLSelectElement).value as GardenCell['sunExposure'] })}>
          <option value="full">Full sun</option>
          <option value="partial">Partial sun</option>
          <option value="shade">Shade</option>
        </select>

        <label class="label" for="cell-crop">Crop family (rotation)</label>
        <select id="cell-crop" value={cell.cropFamily}
          on:change={e => update({ cropFamily: (e.target as HTMLSelectElement).value })}>
          {#each cropFamilyOptions as opt}
            <option value={opt.value}>{opt.label}</option>
          {/each}
        </select>

        <label class="label" for="cell-notes">Notes</label>
        <textarea id="cell-notes" rows="3"
          on:change={e => update({ notes: (e.target as HTMLTextAreaElement).value })}>{cell.notes ?? ''}</textarea>

        <div class="inspector-actions">
          <button class="btn btn-ghost btn-sm" on:click={() => dispatch('addObservation', { cell: cell! })}>
            📓 Log observation
          </button>
          <button class="btn btn-ghost btn-sm" on:click={() => dispatch('logHarvest', { cell: cell! })}>
            🌾 Log harvest
          </button>
        </div>

      <!-- ── Water tab ─────────────────────────────────────────────────── -->
      {:else if activeTab === 'water'}
        <label class="label" for="cell-zone">Irrigation zone</label>
        <select id="cell-zone" value={cell.irrigationZoneId ?? ''}
          on:change={e => {
            const val = (e.target as HTMLSelectElement).value;
            update({ irrigationZoneId: val ? parseInt(val) : null });
          }}>
          <option value="">— None —</option>
          {#each irrigationZones as zone}
            <option value={zone.id}>{zone.name}</option>
          {/each}
        </select>

        {#if linkedZone}
          <div class="zone-info">
            <span class="badge">{linkedZone.method}</span>
            <span class="badge">{linkedZone.durationMinutes} min</span>
            <span class="badge">every {linkedZone.frequencyDays} days</span>
          </div>
        {/if}

      <!-- ── Structure tab ─────────────────────────────────────────────── -->
      {:else if activeTab === 'structure'}
        <label class="label" for="cell-elev">Elevation (0–4 steps)</label>
        <input id="cell-elev" type="range" min="0" max="4" step="1" value={cell.elevationLevel}
          on:input={e => update({ elevationLevel: parseInt((e.target as HTMLInputElement).value) })} />
        <div class="range-val">Level {cell.elevationLevel}</div>

        <label class="label" for="cell-shape">Visual style</label>
        <select id="cell-shape" value={cell.shapeVariant ?? 'default'}
          on:change={e => update({ shapeVariant: (e.target as HTMLSelectElement).value as GardenCell['shapeVariant'] })}>
          <option value="default">Default</option>
          <option value="rounded">Rounded (paths, lawn)</option>
          <option value="organic">Organic blob (natural beds)</option>
          <option value="slope-ne">Slope ↗ NE</option>
          <option value="slope-nw">Slope ↖ NW</option>
          <option value="slope-se">Slope ↘ SE</option>
          <option value="slope-sw">Slope ↙ SW</option>
          <option value="contour">Contour line</option>
        </select>

        {#if cell.terrainType === 'bed'}
          <label class="label" for="cell-mat">Bed material</label>
          <select id="cell-mat" value={cell.bedMaterial}
            on:change={e => update({ bedMaterial: (e.target as HTMLSelectElement).value })}>
            <option value="none">No border</option>
            <option value="wood">Wood boards</option>
            <option value="metal">Cor-Ten metal</option>
            <option value="stone">Stone/brick</option>
            <option value="galvanized">Galvanized</option>
            <option value="plastic">Plastic edging</option>
          </select>
        {/if}

        {#if cell.terrainType === 'fence'}
          <label class="label" for="cell-fence">Fence type</label>
          <select id="cell-fence" value={cell.fenceType}
            on:change={e => update({ fenceType: (e.target as HTMLSelectElement).value })}>
            <option value="picket">Picket</option>
            <option value="privacy">Privacy board</option>
            <option value="split-rail">Split rail</option>
            <option value="chain-link">Chain link</option>
            <option value="wire">Wire/livestock</option>
            <option value="bamboo">Bamboo</option>
          </select>
        {/if}

        <label class="label" for="cell-rowdir">Row direction</label>
        <select id="cell-rowdir" value={cell.rowDirection}
          on:change={e => update({ rowDirection: (e.target as HTMLSelectElement).value })}>
          <option value="none">None</option>
          <option value="ns">N–S</option>
          <option value="ew">E–W</option>
          <option value="ne">↗ NE diagonal</option>
          <option value="nw">↖ NW diagonal</option>
        </select>

      <!-- ── History tab ───────────────────────────────────────────────── -->
      {:else if activeTab === 'history'}
        {#if cell.rotationHistory.length === 0}
          <p class="empty-note">No rotation history for this cell.</p>
        {:else}
          <ul class="history-list">
            {#each [...cell.rotationHistory].reverse() as entry}
              <li class="history-entry">
                <div
                  class="history-family"
                  style="background:{CROP_FAMILY_CONFIG[entry.cropFamily]?.color ?? '#aaa'}"
                ></div>
                <div>
                  <strong>{entry.seasonYear}</strong>
                  <span>{CROP_FAMILY_CONFIG[entry.cropFamily]?.label ?? entry.cropFamily}</span>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    </div>
  {/if}
</aside>

<style>
  .inspector {
    width: 250px;
    flex-shrink: 0;
    border: 1px solid var(--border);
    background: color-mix(in srgb, var(--bg-raised) 92%, #edf5ef);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: var(--shadow-md);
    border-radius: var(--r3);
    backdrop-filter: blur(8px);
  }
  .inspector.is-empty {
    align-items: center;
    justify-content: center;
  }
  .inspector-empty {
    color: var(--text-secondary);
    font-size: 13px;
    text-align: center;
    padding: 28px;
  }

  .inspector-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .cell-coord {
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 600;
    color: var(--text);
    min-width: 36px;
  }
  .cell-terrain {
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 700;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0,0,0,0.18);
  }
  .elevation-badge {
    font-size: 11px;
    color: var(--harvest);
    font-weight: 700;
  }

  .plant-banner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    background: color-mix(in srgb, var(--bg-inset, var(--paper)) 86%, #f8fbf8);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .plant-emoji { font-size: 24px; }
  .plant-info { flex: 1; }
  .plant-info strong { display: block; font-size: 12.5px; }
  .plant-info span { font-size: 11px; color: var(--text-soft); }
  .plant-status {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--moss);
  }

  .inspector-tabs {
    display: flex;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .inspector-tab {
    flex: 1;
    padding: 8px 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-soft);
    border-bottom: 2px solid transparent;
    transition: all var(--transition, 0.18s);
    background: none;
    border-top: none;
    border-left: none;
    border-right: none;
    cursor: pointer;
  }
  .inspector-tab:hover { color: var(--text); }
  .inspector-tab.is-active {
    color: var(--accent-hover);
    border-bottom-color: var(--accent);
  }

  .inspector-body {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }

  :global(.inspector-body .label) { margin-bottom: 3px; }
  :global(.inspector-body select),
  :global(.inspector-body input[type="text"]),
  :global(.inspector-body textarea) {
    width: 100%;
  }
  :global(.inspector-body textarea) {
    resize: vertical;
    min-height: 60px;
  }

  .range-val {
    font-size: 12px;
    color: var(--text-soft);
    text-align: right;
    font-weight: 500;
  }

  .zone-info {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 6px;
  }

  .inspector-actions {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .empty-note {
    font-size: 12px;
    color: var(--text-soft);
    text-align: center;
    padding: 20px 0;
  }

  .history-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .history-entry {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12.5px;
    padding: 6px 0;
  }
  .history-family {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex-shrink: 0;
    box-shadow: inset 0 0 0 1px rgba(0,0,0,0.1);
  }
  .history-entry strong { display: block; font-weight: 600; }
  .history-entry span { color: var(--text-soft); }
</style>
