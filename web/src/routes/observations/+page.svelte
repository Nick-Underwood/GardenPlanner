<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { marked } from 'marked';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import { spatialHierarchyStore } from '$lib/stores/spatialHierarchy.js';
  import type { Observation } from '$lib/types.js';

  let observations: Observation[] = [];
  let showAddForm = false;
  let filterTag = '';

  const COMMON_TAGS = ['disease', 'pest', 'weather', 'success', 'failure', 'note', 'photo'];

  let newObs = {
    observationDate: new Date().toISOString().slice(0, 10),
    body: '',
    tags: [] as string[],
    photoUrls: [] as string[],
    tagInput: '',
    photoInput: '',
    parcelId: null as number | null,
    zoneId: null as number | null,
  };

  $: gardenId = $settingsStore.activeGardenId;

  // ADR-0004 H3: spatial linkage for observations.
  let parcels = get(spatialHierarchyStore).parcels;
  let zones = get(spatialHierarchyStore).zones;
  spatialHierarchyStore.subscribe((h) => {
    parcels = h.parcels;
    zones = h.zones;
  });
  $: selectableZones = newObs.parcelId
    ? zones.filter((z) => z.parcelId === newObs.parcelId)
    : zones;

  onMount(async () => {
    if (gardenId) {
      void spatialHierarchyStore.load(gardenId).catch(() => null);
      await load();
    }
  });
  $: if (gardenId) { void spatialHierarchyStore.load(gardenId).catch(() => null); load(); }

  // ADR-0004 H3: shared location-label helper (single source of truth).
  const locationLabel = spatialHierarchyStore.locationLabel;

  async function load() {
    if (!gardenId) return;
    observations = await api.observations.list({ gardenId, tag: filterTag || undefined });
  }

  async function addObs() {
    if (!gardenId || !newObs.body) return;
    const created = await api.observations.create({
      gardenId,
      observationDate: newObs.observationDate,
      body: newObs.body,
      tags: newObs.tags,
      photoUrls: newObs.photoUrls,
      ...(newObs.parcelId != null ? { parcelId: newObs.parcelId } : {}),
      ...(newObs.zoneId != null ? { zoneId: newObs.zoneId } : {}),
    });
    observations = [created, ...observations];
    showAddForm = false;
    newObs = { observationDate: new Date().toISOString().slice(0, 10), body: '', tags: [], photoUrls: [], tagInput: '', photoInput: '', parcelId: null, zoneId: null };
    toast('Observation saved', 'success');
  }

  async function deleteObs(id: number) {
    await api.observations.delete(id);
    observations = observations.filter(o => o.id !== id);
  }

  function addTag(tag: string) {
    if (tag && !newObs.tags.includes(tag)) {
      newObs.tags = [...newObs.tags, tag];
    }
    newObs.tagInput = '';
  }

  function addPhoto(url: string) {
    if (url && !newObs.photoUrls.includes(url)) {
      newObs.photoUrls = [...newObs.photoUrls, url];
    }
    newObs.photoInput = '';
  }

  $: allTags = Array.from(new Set(observations.flatMap(o => o.tags)));
</script>

<div class="page-header">
  <h1>Field Journal</h1>
  <button class="btn btn-primary" on:click={() => showAddForm = !showAddForm}>+ Observation</button>
</div>

{#if showAddForm}
  <div class="card" style="margin: 0 20px 12px">
    <div style="display:grid;grid-template-columns:160px 1fr;gap:12px">
      <div><span class="label">Date</span><input type="date" bind:value={newObs.observationDate} style="width:100%"/></div>
    </div>
    <div style="margin-top:8px">
      <span class="label">Notes (Markdown supported)</span>
      <textarea bind:value={newObs.body} rows="5" style="width:100%;resize:vertical"
        placeholder="What did you observe? Pest, disease, growth progress, weather..."></textarea>
    </div>
    <div style="margin-top:8px">
      <span class="label">Tags</span>
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">
        {#each COMMON_TAGS as t}
          <button class="tag-chip" class:is-active={newObs.tags.includes(t)}
            on:click={() => addTag(t)}>{t}</button>
        {/each}
      </div>
      <div style="display:flex;gap:6px">
        <input bind:value={newObs.tagInput} placeholder="Custom tag…" on:keydown={e => e.key === 'Enter' && addTag(newObs.tagInput)}/>
        <button class="btn btn-ghost btn-sm" on:click={() => addTag(newObs.tagInput)}>Add</button>
      </div>
      {#if newObs.tags.length > 0}
        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">
          {#each newObs.tags as t}
            <span class="badge">{t} <button on:click={() => newObs.tags = newObs.tags.filter(x => x !== t)}>×</button></span>
          {/each}
        </div>
      {/if}
    </div>
    <div style="margin-top:8px">
      <span class="label">Photo URLs</span>
      <div style="display:flex;gap:6px">
        <input bind:value={newObs.photoInput} placeholder="https://..." on:keydown={e => e.key === 'Enter' && addPhoto(newObs.photoInput)} style="flex:1"/>
        <button class="btn btn-ghost btn-sm" on:click={() => addPhoto(newObs.photoInput)}>Add</button>
      </div>
      {#each newObs.photoUrls as url}
        <div style="display:flex;align-items:center;gap:6px;margin-top:4px">
          <a href={url} target="_blank" style="font-size:12px;color:var(--sky);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{url}</a>
          <button on:click={() => newObs.photoUrls = newObs.photoUrls.filter(u => u !== url)}>×</button>
        </div>
      {/each}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
      <div><span class="label">Parcel (location)</span>
        <select bind:value={newObs.parcelId} on:change={() => { newObs.zoneId = null; }} style="width:100%">
          <option value={null}>— No location —</option>
          {#each parcels as parcel}
            <option value={parcel.id}>{parcel.name}</option>
          {/each}
        </select>
      </div>
      <div><span class="label">Zone (optional)</span>
        <select bind:value={newObs.zoneId} style="width:100%" disabled={!newObs.parcelId}>
          <option value={null}>— Whole parcel —</option>
          {#each selectableZones as zone}
            <option value={zone.id}>{zone.name}</option>
          {/each}
        </select>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="btn btn-primary" on:click={addObs} disabled={!newObs.body}>Save observation</button>
      <button class="btn btn-ghost" on:click={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  <!-- Tag filter -->
  {#if allTags.length > 0}
    <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">
      <span style="font-size:11px;color:var(--text-soft)">Filter by tag:</span>
      <button class="tag-chip" class:is-active={filterTag === ''}
        on:click={async () => { filterTag=''; await load(); }}>All</button>
      {#each allTags as t}
        <button class="tag-chip" class:is-active={filterTag === t}
          on:click={async () => { filterTag=t; await load(); }}>{t}</button>
      {/each}
    </div>
  {/if}

  <!-- Timeline -->
  <div class="obs-timeline">
    {#each observations as obs (obs.id)}
      <div class="obs-card card">
        <div class="obs-header">
          <span class="obs-date">{obs.observationDate}</span>
          {#if obs.plant}<span class="obs-plant">{obs.plant.emoji} {obs.plant.name}</span>{/if}
          {#if locationLabel(obs)}<span class="obs-loc">{locationLabel(obs)}</span>{/if}
          <div style="margin-left:auto;display:flex;gap:4px">
            {#each obs.tags as t}<span class="badge">{t}</span>{/each}
          </div>
          <button class="delete-btn" on:click={() => deleteObs(obs.id)}>×</button>
        </div>
        <!-- Render markdown body -->
        <div class="obs-body">{@html marked.parse(obs.body)}</div>
        <!-- Photos -->
        {#if obs.photoUrls.length > 0}
          <div class="obs-photos">
            {#each obs.photoUrls as url}
              <a href={url} target="_blank" rel="noopener">
                <img src={url} alt="Observation" loading="lazy" on:error={(e) => (e.target as HTMLImageElement).style.display='none'}/>
              </a>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <div class="empty-state">No observations yet. Start keeping field notes!</div>
    {/each}
  </div>
</div>

<style>
  .tag-chip { padding:4px 12px;border-radius:20px;font-size:11px;font-weight:600;border:1px solid var(--border);background:rgba(255,255,255,0.48);color:var(--text);cursor:pointer;transition:all var(--transition);box-shadow:var(--shadow-xs);backdrop-filter:blur(4px); }
  .tag-chip:hover { background:rgba(255,255,255,0.72);border-color:var(--border-strong);box-shadow:var(--shadow-sm); }
  .tag-chip.is-active { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-sm); }
  .obs-timeline { display:flex;flex-direction:column;gap:12px; }
  .obs-card { padding:18px;transition:all var(--transition); }
  .obs-card:hover { box-shadow:var(--shadow-md);border-color:var(--border-strong);transform:translateY(-1px); }
  .obs-header { display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap; }
  .obs-date { font-size:11.5px;color:var(--text-soft);font-family:monospace;background:rgba(157,181,163,0.14);padding:3px 9px;border-radius:var(--r);border:1px solid var(--border); }
  .obs-plant { font-size:12.5px;font-weight:600; }
  .delete-btn { background:none;border:none;cursor:pointer;color:var(--text-soft);font-size:18px;opacity:0;transition:all var(--transition);width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center; }
  .obs-card:hover .delete-btn { opacity:1; }
  .delete-btn:hover { background:rgba(172,94,85,0.15);color:#8e473f; }
  .obs-body :global(p) { margin:0 0 8px;font-size:13.5px;line-height:1.65; }
  .obs-body :global(ul), .obs-body :global(ol) { margin:0 0 8px;padding-left:20px;font-size:13.5px; }
  .obs-body :global(strong) { font-weight:600; }
  .obs-body :global(em) { font-style:italic;color:var(--text-soft); }
  .obs-photos { display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;padding-top:12px;border-top:1px solid var(--border); }
  .obs-photos a { display:block;border-radius:var(--r2);overflow:hidden;box-shadow:var(--shadow-sm);transition:transform var(--transition),box-shadow var(--transition); }
  .obs-photos a:hover { transform:scale(1.04);box-shadow:var(--shadow-md); }
  .obs-photos img { width:110px;height:88px;object-fit:cover;display:block; }
  .obs-loc { font-size:12px;font-weight:600;color:var(--accent);background:rgba(157,181,163,0.14);padding:3px 9px;border-radius:var(--r);border:1px solid var(--border); }
  .empty-state { text-align:center;color:var(--text-soft);padding:48px 32px;font-size:14px; }
</style>
