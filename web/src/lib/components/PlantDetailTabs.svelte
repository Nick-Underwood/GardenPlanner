<script lang="ts">
  import type { PlantWithDays } from '$lib/varieties/pivot.js';
  import type { PlantTemplate } from '$lib/types.js';
  import { CROP_FAMILY_CONFIG } from '$lib/types.js';
  import GuideTimeline from '$lib/components/GuideTimeline.svelte';
  import GuideMatrix from '$lib/components/GuideMatrix.svelte';
  import GuideDecisionCards from '$lib/components/GuideDecisionCards.svelte';
  import {
    buildPlantGuideTimeline,
    buildPlantGuideMatrix,
    buildPlantDecisionCards,
  } from '$lib/guides/primitives.js';

  export let plant: PlantWithDays;
  export let companion: (slug: string) => PlantTemplate | undefined = () => undefined;
  export let onCareGuide: () => void = () => {};
  export let onDelete: () => void = () => {};

  type Tab = 'overview' | 'growing' | 'care' | 'companion' | 'notes';
  let activeTab: Tab = 'overview';

  $: guideTimeline = buildPlantGuideTimeline(plant);
  $: guideMatrix = buildPlantGuideMatrix(plant);
  $: guideDecisionCards = buildPlantDecisionCards(plant);

  const tabs: Array<{ id: Tab; label: string; icon: string }> = [
    { id: 'overview', label: 'Overview', icon: '🌿' },
    { id: 'growing', label: 'Growing', icon: '🌱' },
    { id: 'care', label: 'Care', icon: '💧' },
    { id: 'companion', label: 'Companions', icon: '🤝' },
    { id: 'notes', label: 'Notes', icon: '📝' },
  ];

  function tabCount(id: Tab): number {
    switch (id) {
      case 'companion': return plant.companionPlants.length + plant.antagonistPlants.length;
      case 'notes': return plant.diseaseNotes || plant.careNotes ? 1 : 0;
      default: return 0;
    }
  }
</script>

<div class="plant-detail card">
  <div class="detail-header">
    <span class="detail-emoji">{plant.emoji}</span>
    <div>
      <h2>{plant.name}</h2>
      {#if plant.scientificName}<p class="detail-sci">{plant.scientificName}</p>{/if}
      <div class="detail-badges">
        <span class="badge">{plant.category}</span>
        <span class="badge" style="background:#6b3fa020;color:#5a2d91">{plant.plantType}</span>
        <span class="badge" style="background:{CROP_FAMILY_CONFIG[plant.cropFamily]?.color ?? '#aaa'}22">
          {(CROP_FAMILY_CONFIG[plant.cropFamily]?.label ?? plant.cropFamily) || 'No family'}
        </span>
        {#if plant.isPerennial}<span class="badge" style="background:#9E6BAF22">Perennial</span>{/if}
      </div>
    </div>
    <div class="detail-actions">
      <button class="btn btn-primary btn-sm" onclick={onCareGuide}>📖 Care guide</button>
      {#if plant.userId}
        <button class="btn btn-danger btn-sm" onclick={onDelete}>Delete</button>
      {/if}
    </div>
  </div>

  <!-- Tab navigation -->
  <div class="tab-bar" role="tablist" aria-label="Plant detail sections">
    {#each tabs as tab}
      <button
        class="tab-btn"
        class:is-active={activeTab === tab.id}
        role="tab"
        aria-selected={activeTab === tab.id}
        aria-controls="tab-panel-{tab.id}"
        onclick={() => activeTab = tab.id}
      >
        <span class="tab-icon" aria-hidden="true">{tab.icon}</span>
        {tab.label}
        {#if tabCount(tab.id) > 0}
          <span class="tab-count">{tabCount(tab.id)}</span>
        {/if}
      </button>
    {/each}
  </div>

  <!-- Tab panels -->
  <div class="tab-panel" id="tab-panel-{activeTab}" role="tabpanel">
    {#if activeTab === 'overview'}
      <p class="detail-desc">{plant.description || 'No description available.'}</p>
      <div class="detail-grid">
        <div class="detail-stat"><span class="label">Sun</span>{plant.sun}</div>
        <div class="detail-stat"><span class="label">Water</span>{plant.water}</div>
        <div class="detail-stat"><span class="label">USDA Zones</span>{plant.usdaZones.join(', ') || 'n/a'}</div>
        <div class="detail-stat"><span class="label">Spacing</span>{plant.spacingIn}" × {plant.rowSpacingIn}"</div>
        <div class="detail-stat"><span class="label">Days to harvest</span>
          {plant.daysToMaturityMin ?? '?'}–{plant.daysToMaturityMax ?? '?'} days</div>
        {#if plant.cultivar}
          <div class="detail-stat"><span class="label">Cultivar</span>{plant.cultivar}</div>
        {/if}
        {#if plant.indoorWeeksBefore}
          <div class="detail-stat"><span class="label">Start indoors</span>{plant.indoorWeeksBefore} weeks before last frost</div>
        {/if}
      </div>
    {:else if activeTab === 'growing'}
      <div class="detail-grid">
        {#if plant.successionIntervalDays !== null}
          <div class="detail-stat"><span class="label">Succession interval</span>{plant.successionIntervalDays} days</div>
        {/if}
        {#if plant.transplantOffset !== 0}
          <div class="detail-stat"><span class="label">Transplant offset</span>
            {plant.transplantOffset > 0 ? '+' : ''}{plant.transplantOffset} weeks from last frost</div>
        {/if}
        {#if plant.frostToleranceC !== null}
          <div class="detail-stat"><span class="label">Frost tolerance</span>{plant.frostToleranceC} °C</div>
        {/if}
        {#if plant.heatToleranceC !== null}
          <div class="detail-stat"><span class="label">Heat tolerance</span>{plant.heatToleranceC} °C</div>
        {/if}
        {#if plant.storageLifeDays !== null}
          <div class="detail-stat"><span class="label">Storage life</span>{plant.storageLifeDays} days</div>
        {/if}
      </div>
      <!-- Spread info -->
      <div class="spread-section">
        <span class="label">Canopy spread</span>
        <div class="spread-stages">
          {#each ['seedling','midlife','mature'] as stage}
            <div class="spread-stage">
              <div class="spread-circle"
                style="width:{Math.max(plant.spread[stage as keyof typeof plant.spread] * 1.5, 20)}px;
                       height:{Math.max(plant.spread[stage as keyof typeof plant.spread] * 1.5, 20)}px">
              </div>
              <span>{stage}</span>
              <strong>{plant.spread[stage as keyof typeof plant.spread]}"</strong>
            </div>
          {/each}
        </div>
      </div>
    {:else if activeTab === 'care'}
      <GuideTimeline items={guideTimeline} />
      <GuideMatrix rows={guideMatrix} />
      <GuideDecisionCards cards={guideDecisionCards} />
    {:else if activeTab === 'companion'}
      {#if plant.companionPlants.length > 0}
        <div class="companion-section">
          <span class="label">Good companions</span>
          <div class="companion-list">
            {#each plant.companionPlants as slug}
              {@const p = companion(slug)}
              <span class="companion-tag good" title={p?.name ?? slug}>{p?.emoji ?? '🌱'} {p?.name ?? slug}</span>
            {/each}
          </div>
        </div>
      {/if}
      {#if plant.antagonistPlants.length > 0}
        <div class="companion-section">
          <span class="label">Avoid planting with</span>
          <div class="companion-list">
            {#each plant.antagonistPlants as slug}
              {@const p = companion(slug)}
              <span class="companion-tag bad">{p?.emoji ?? '🌱'} {p?.name ?? slug}</span>
            {/each}
          </div>
        </div>
      {/if}
      {#if plant.companionPlants.length === 0 && plant.antagonistPlants.length === 0}
        <p class="detail-desc">No companion planting data available for this plant.</p>
      {/if}
    {:else if activeTab === 'notes'}
      {#if plant.diseaseNotes}
        <div class="detail-stat"><span class="label">Disease and pest notes</span>{plant.diseaseNotes}</div>
      {/if}
      {#if plant.careNotes}
        <div class="detail-stat"><span class="label">Care notes</span>{plant.careNotes}</div>
      {/if}
      {#if plant.sourceName || plant.sourceLastVerified}
        <div class="detail-stat"><span class="label">Source</span>
          {plant.sourceName || 'Unknown'} ({plant.sourceConfidence}){plant.sourceLastVerified ? `, verified ${plant.sourceLastVerified}` : ''}
        </div>
      {/if}
      {#if !plant.diseaseNotes && !plant.careNotes && !plant.sourceName && !plant.sourceLastVerified}
        <p class="detail-desc">No notes recorded for this plant.</p>
      {/if}
    {/if}
  </div>
</div>

<style>
  .plant-detail { flex: 1; overflow-y: auto; display: flex; flex-direction: column; }
  .detail-header { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 14px; }
  .detail-emoji { font-size: 52px; flex-shrink: 0; }
  .detail-badges { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
  .detail-actions { margin-left: auto; display: flex; gap: 8px; flex-shrink: 0; }

  .tab-bar {
    display: flex;
    gap: 2px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 14px;
    overflow-x: auto;
  }
  .tab-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border: none;
    background: none;
    color: var(--text-soft);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    transition: all var(--transition);
  }
  .tab-btn:hover { color: var(--text); background: rgba(255,255,255,0.3); }
  .tab-btn.is-active {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .tab-icon { font-size: 15px; }
  .tab-count {
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 10px;
  }

  .tab-panel { animation: fadeIn 0.2s var(--ease); }
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .detail-desc { color: var(--text-soft); font-size: 13.5px; margin-bottom: 18px; line-height: 1.6; }
  .detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 18px; }
  .detail-stat { font-size: 13.5px; padding: 6px 0; }
  .detail-stat .label { font-weight: 700; color: var(--text-soft); margin-right: 4px; }

  .companion-section { margin-bottom: 14px; }
  .companion-list { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .companion-tag { padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; transition: transform var(--transition); }
  .companion-tag:hover { transform: scale(1.04); }
  .companion-tag.good { background: rgba(111,145,123,0.12); color: var(--leaf); border: 1px solid rgba(111,145,123,0.22); }
  .companion-tag.bad  { background: rgba(172,94,85,0.08); color: #8e473f; border: 1px solid rgba(172,94,85,0.18); }

  .spread-section { margin-top: 14px; }
  .spread-stages { display: flex; gap: 28px; align-items: flex-end; margin-top: 10px; }
  .spread-stage { display: flex; flex-direction: column; align-items: center; gap: 5px; font-size: 11px; font-weight: 500; }
  .spread-circle {
    border-radius: 50%;
    background: radial-gradient(circle, var(--sage) 0%, rgba(90,140,60,0.15) 70%);
    border: 2px solid var(--sage);
    min-width: 20px; min-height: 20px;
    transition: transform var(--transition);
  }
  .spread-circle:hover { transform: scale(1.1); }

  .label { font-weight: 700; color: var(--text-soft); font-size: 12px; }

  @media (prefers-reduced-motion: reduce) {
    .tab-panel { animation: none; }
  }
</style>
