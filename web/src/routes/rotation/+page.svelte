<script lang="ts">
  import { onMount } from 'svelte';
  import { gardenStore, settingsStore, rotationConflicts } from '$lib/stores/index.js';
  import { api } from '$lib/api.js';
  import type { GardenCell, Garden } from '$lib/types.js';
  import { CROP_FAMILY_CONFIG } from '$lib/types.js';

  $: garden = $gardenStore.garden;
  $: cells = $gardenStore.cells;
  $: conflicts = $rotationConflicts;
  $: gardenId = $settingsStore.activeGardenId;

  // Year range for history
  $: allYears = [...new Set(
    cells.flatMap(c => c.rotationHistory.map(h => h.seasonYear as string))
  )].sort().reverse();

  let viewYear = '';
  $: if (!viewYear && allYears.length > 0) viewYear = allYears[0];

  // Build a grid view of rotation history for the selected year
  interface CellHistory {
    cell: GardenCell;
    entry: { seasonYear: string; cropFamily: string; plantName?: string } | null;
    current: string;
  }

  $: historyGrid = cells.map(cell => {
    const entry = viewYear
      ? cell.rotationHistory.find(h => h.seasonYear === viewYear) ?? null
      : null;
    return { cell, entry, current: cell.cropFamily };
  });

  $: conflictCount = conflicts.size;

  function colLabel(col: number): string {
    let s = '', c = col;
    do { s = String.fromCharCode(65 + c % 26) + s; c = Math.floor(c / 26) - 1; } while (c >= 0);
    return s;
  }

  function familyColor(family: string): string {
    return CROP_FAMILY_CONFIG[family]?.color ?? '#aaa';
  }

  // Suggest rotation: for each cell with a conflict, suggest a different family
  const ROTATION_ORDER = ['legume','leafy','root','allium','brassica','fruiting','cucurbit'];
  function suggestFamily(cell: GardenCell): string | null {
    if (!cell.cropFamily) return null;
    const recentFamilies = cell.rotationHistory.slice(-3).map(h => h.cropFamily);
    return ROTATION_ORDER.find(f => !recentFamilies.includes(f)) ?? null;
  }
</script>

<div class="page-header">
  <h1>Crop Rotation Tracker</h1>
  {#if conflictCount > 0}
    <span class="conflict-badge-header">⚠ {conflictCount} rotation conflict{conflictCount !== 1 ? 's' : ''}</span>
  {/if}
</div>

<div class="page-body" style="display:flex;flex-direction:column;gap:16px">
  {#if !garden}
    <div class="empty-state">Select a garden to view rotation history.</div>
  {:else}
    <!-- Year selector -->
    <div style="display:flex;gap:8px;align-items:center">
      <span class="label" style="margin:0">Viewing year:</span>
      {#each allYears as y}
        <button class="filter-chip" class:is-active={viewYear === y} on:click={() => viewYear = y}>{y}</button>
      {/each}
      <button class="filter-chip" class:is-active={viewYear === ''} on:click={() => viewYear = ''}>Current</button>
    </div>

    <!-- Legend -->
    <div class="legend">
      {#each Object.entries(CROP_FAMILY_CONFIG).filter(([k]) => k) as [family, cfg]}
        <div class="legend-item">
          <span class="legend-dot" style="background:{cfg.color}"></span>
          {cfg.label}
        </div>
      {/each}
      <div class="legend-item">
        <span class="legend-dot" style="background:#aaa"></span>
        Empty
      </div>
      <div class="legend-item">
        <span class="conflict-indicator">⚠</span>
        Rotation conflict
      </div>
    </div>

    <!-- Grid view -->
    <div class="rotation-grid-container">
      <!-- Column headers -->
      <div class="rotation-col-headers">
        <div style="width:28px"></div>
        {#each Array(garden.gridCols) as _, c}
          <div class="rotation-col-header">{colLabel(c)}</div>
        {/each}
      </div>

      {#each Array(garden.gridRows) as _, r}
        <div class="rotation-row">
          <div class="rotation-row-num">{r + 1}</div>
          {#each Array(garden.gridCols) as _, c}
            {@const item = historyGrid.find(h => h.cell.row === r && h.cell.col === c)}
            {@const family = viewYear ? item?.entry?.cropFamily ?? '' : item?.current ?? ''}
            {@const hasConflict = conflicts.has(`${r}-${c}`) && !viewYear}
            <div
              class="rotation-cell"
              class:has-conflict={hasConflict}
              style="background:{familyColor(family)}"
              title="{colLabel(c)}{r + 1}: {family ? (CROP_FAMILY_CONFIG[family]?.label ?? family) : 'Empty'}"
            >
              {#if hasConflict}<span class="conflict-symbol">⚠</span>{/if}
            </div>
          {/each}
        </div>
      {/each}
    </div>

    <!-- Conflict table -->
    {#if conflictCount > 0 && !viewYear}
      <div class="conflict-table card">
        <h3 style="margin-bottom:12px">Rotation Conflicts — Suggested Alternatives</h3>
        <table>
          <thead>
            <tr>
              <th>Cell</th>
              <th>Current family</th>
              <th>Recent history (3yr)</th>
              <th>Suggested alternative</th>
            </tr>
          </thead>
          <tbody>
            {#each cells.filter(c => conflicts.has(`${c.row}-${c.col}`)) as cell}
              {@const suggested = suggestFamily(cell)}
              <tr>
                <td><strong>{colLabel(cell.col)}{cell.row + 1}</strong></td>
                <td>
                  <span class="family-chip" style="background:{familyColor(cell.cropFamily)}22;color:{familyColor(cell.cropFamily)}">
                    {CROP_FAMILY_CONFIG[cell.cropFamily]?.label ?? cell.cropFamily}
                  </span>
                </td>
                <td>
                  {#each cell.rotationHistory.slice(-3).reverse() as h}
                    <span class="family-chip" style="background:{familyColor(h.cropFamily)}22;color:{familyColor(h.cropFamily)}">
                      {h.seasonYear}: {CROP_FAMILY_CONFIG[h.cropFamily]?.label ?? h.cropFamily}
                    </span>
                  {/each}
                </td>
                <td>
                  {#if suggested}
                    <span class="family-chip suggest" style="background:{familyColor(suggested)}22;color:{familyColor(suggested)}">
                      ✓ {CROP_FAMILY_CONFIG[suggested]?.label ?? suggested}
                    </span>
                  {:else}
                    <span style="color:var(--text-soft);font-size:12px">Rest/fallow</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
</div>

<style>
  .conflict-badge-header { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:700;background:rgba(172,94,85,0.1);color:#8e473f;border:1px solid rgba(172,94,85,0.22); }
  .filter-chip { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:600;border:1px solid var(--border-strong);background:var(--bg-raised);color:var(--text);cursor:pointer;transition:all var(--transition);box-shadow:var(--shadow-xs); }
  .filter-chip:hover { background:var(--paper);box-shadow:var(--shadow-sm); }
  .filter-chip.is-active { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-sm); }

  .legend { display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:10px 14px;background:var(--bg-raised);border-radius:var(--r2);box-shadow:var(--shadow-xs); }
  .legend-item { display:flex;align-items:center;gap:5px;font-size:11px;color:var(--text-soft);font-weight:500; }
  .legend-dot { width:12px;height:12px;border-radius:3px;flex-shrink:0; }
  .conflict-indicator { color:var(--warning);font-size:13px; }

  .rotation-grid-container { overflow:auto;background:var(--bg-raised);border-radius:var(--r3);padding:14px;box-shadow:var(--shadow-sm); }
  .rotation-col-headers { display:flex;gap:1px;margin-bottom:2px; }
  .rotation-col-header { flex:0 0 28px;text-align:center;font-size:9px;font-weight:700;color:var(--text-soft); }
  .rotation-row { display:flex;gap:1px;margin-bottom:1px; }
  .rotation-row-num { flex:0 0 28px;font-size:9px;color:var(--text-soft);display:flex;align-items:center;justify-content:flex-end;padding-right:4px;font-weight:600; }

  .rotation-cell {
    flex:0 0 28px;height:28px;border-radius:3px;
    position:relative;display:flex;align-items:center;justify-content:center;
    border:1px solid rgba(0,0,0,0.06);
    transition:transform var(--transition), box-shadow var(--transition);cursor:default;
  }
  .rotation-cell:hover { transform:scale(1.2);z-index:2;box-shadow:var(--shadow-md); }
  .rotation-cell.has-conflict { outline:2px solid var(--danger);outline-offset:1px; }
  .conflict-symbol { font-size:10px;color:var(--danger); }

  .conflict-table { overflow-x:auto; }
  table { width:100%;border-collapse:collapse;font-size:12.5px; }
  th { text-align:left;padding:10px 12px;border-bottom:2px solid var(--border-strong);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-soft); }
  td { padding:10px 12px;border-bottom:1px solid var(--border);vertical-align:middle; }
  tr:hover td { background:rgba(0,0,0,0.015); }
  .family-chip { display:inline-block;padding:3px 10px;border-radius:12px;font-size:11px;font-weight:600;margin:2px; }
  .family-chip.suggest { border:1px dashed currentColor; }
  .empty-state { text-align:center;color:var(--text-soft);padding:48px 32px;font-size:14px; }
</style>
