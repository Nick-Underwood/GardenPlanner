<script lang="ts">
  import type { PlantWithDays } from '$lib/varieties/pivot.js';

  export let plant: PlantWithDays;
  export let selected = false;
  export let onSelect: (plant: PlantWithDays) => void = () => {};
  export let showDays = true;
</script>

<button
  class="plant-passport"
  class:is-selected={selected}
  onclick={() => onSelect(plant)}
  aria-pressed={selected}
  aria-label={`${plant.name} — ${plant.scientificName || ''}`}
>
  <div class="passport-header">
    <span class="passport-emoji">{plant.emoji}</span>
    {#if showDays && plant.daysToMaturityMin}
      <span class="passport-days">{plant.daysToMaturityMin}d</span>
    {/if}
  </div>
  <div class="passport-body">
    <div class="passport-name">{plant.name}</div>
    {#if plant.scientificName}
      <div class="passport-sci"><em>{plant.scientificName}</em></div>
    {/if}
  </div>
  <div class="passport-tags">
    <span class="passport-tag">{plant.plantType}</span>
    {#if plant.isPerennial}<span class="passport-tag passport-tag-perennial">perennial</span>{/if}
    {#if plant.cultivar}
      <span class="passport-tag passport-tag-cultivar">{plant.cultivar}</span>
    {/if}
  </div>
</button>

<style>
  .plant-passport {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--bg-raised);
    cursor: pointer;
    text-align: left;
    transition: all var(--transition);
    min-height: 110px;
  }
  .plant-passport:hover {
    border-color: var(--accent);
    transform: translateY(-2px);
    box-shadow: var(--shadow-sm);
  }
  .plant-passport.is-selected {
    border-color: var(--accent);
    background: linear-gradient(135deg, rgba(111,145,123,0.15), rgba(111,145,123,0.05));
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .passport-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .passport-emoji { font-size: 28px; flex-shrink: 0; }
  .passport-days {
    font-size: 11px;
    font-weight: 700;
    color: var(--text-soft);
    background: var(--bg-inset);
    padding: 2px 8px;
    border-radius: 10px;
    white-space: nowrap;
  }

  .passport-body { flex: 1; }
  .passport-name { font-size: 14px; font-weight: 600; line-height: 1.3; }
  .passport-sci { font-size: 11px; color: var(--text-soft); font-style: italic; margin-top: 2px; }

  .passport-tags { display: flex; gap: 4px; flex-wrap: wrap; }
  .passport-tag {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-soft);
    background: var(--bg-inset);
    padding: 2px 7px;
    border-radius: 8px;
    white-space: nowrap;
  }
  .passport-tag-perennial { background: #9E6BAF22; color: #7d4f8e; }
  .passport-tag-cultivar { background: #6b3fa020; color: #5a2d91; }
</style>
