<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { plantStore, settingsStore, toast } from '$lib/stores/index.js';
  import PlantCareModal from '$lib/components/PlantCareModal.svelte';
  import PlantDetailTabs from '$lib/components/PlantDetailTabs.svelte';
  import PlantActionToolbar from '$lib/components/PlantActionToolbar.svelte';
  import PlantPassportCard from '$lib/components/PlantPassportCard.svelte';
  import FilterChip from '$lib/components/FilterChip.svelte';
  import EmptyState from '$lib/components/EmptyState.svelte';
  import IconPicker from '$lib/components/IconPicker.svelte';
  import GuideTimeline from '$lib/components/GuideTimeline.svelte';
  import GuideMatrix from '$lib/components/GuideMatrix.svelte';
  import GuideDecisionCards from '$lib/components/GuideDecisionCards.svelte';
  import {
    buildPlantGuideTimeline,
    buildPlantGuideMatrix,
    buildPlantDecisionCards,
  } from '$lib/guides/primitives.js';
  import {
    sortPlants,
    type PlantLibrarySort,
    type PlantWithDays,
  } from '$lib/varieties/pivot.js';
  import type { PlantTemplate, PlantCategory, CropFamily } from '$lib/types.js';
  import { CROP_FAMILY_CONFIG } from '$lib/types.js';
  import { loadPlants } from '$lib/plantCache.js';

  let plants: PlantWithDays[] = [];
  let search = '';
  let searchEl: HTMLInputElement | null = null;
  let filterCategory: PlantCategory | '' = '';
  let filterFamily: CropFamily | '' = '';
  let filterPerennial: '' | 'true' | 'false' = '';
  let filterPlantType: '' | 'annual' | 'perennial' | 'shrub' | 'tree' | 'vine' | 'groundcover' = '';
  let filterZone = '';
  let selected: PlantWithDays | null = null;
  let showAddForm = false;
  let showCareModal = false;
  let view: 'cards' | 'species' = 'cards';

  // Bulk selection
  let selectedIds: Set<number> = new Set();
  let bulkMode = false;

  function toggleBulkMode() {
    bulkMode = !bulkMode;
    if (!bulkMode) clearSelection();
  }
  function togglePlantSelection(id: number) {
    if (selectedIds.has(id)) selectedIds.delete(id);
    else selectedIds.add(id);
    selectedIds = new Set(selectedIds);
  }
  function clearSelection() {
    selectedIds.clear();
    selectedIds = new Set();
  }
  async function bulkDelete() {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} selected plants?`)) return;
    try {
      await Promise.all([...selectedIds].map(id => api.plants.delete(id)));
      plants = plants.filter(p => !selectedIds.has(p.id));
      plantStore.set({ plants, loaded: true });
      clearSelection();
      toast(`Deleted ${selectedIds.size} plants`, 'success');
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    }
  }
  function bulkAddToGarden() {
    if (selectedIds.size === 0) return;
    toast(`Queued ${selectedIds.size} plants to add to garden`, 'info');
    clearSelection();
  }

  // Species Index data (botanical taxonomy grouped by genus)
  let taxonomy: Awaited<ReturnType<typeof api.plants.taxonomy>> | null = null;
  async function loadTaxonomy() {
    try { taxonomy = await api.plants.taxonomy(); } catch { taxonomy = null; }
  }
  $: if (view === 'species' && !taxonomy) loadTaxonomy();

  // Group genera by crop family for the Species Index
  $: familyGroups = (() => {
    if (!taxonomy) return [];
    const famMap = new Map<string, Array<typeof taxonomy.genera[number]>>();
    for (const g of taxonomy.genera) {
      // Derive family from loaded plants (taxonomy API doesn't return family per genus)
      const sample = plants.find(p => p.slug === g.plants[0]?.slug);
      const fam = sample?.cropFamily || 'uncategorized';
      if (!famMap.has(fam)) famMap.set(fam, []);
      famMap.get(fam)!.push(g);
    }
    return [...famMap.entries()]
      .map(([family, genera]) => ({
        family,
        familyLabel: CROP_FAMILY_CONFIG[family as CropFamily]?.label ?? family,
        familyColor: CROP_FAMILY_CONFIG[family as CropFamily]?.color ?? '#aaa',
        genera,
      }))
      .sort((a, b) => a.familyLabel.localeCompare(b.familyLabel));
  })();

  $: sortBy = $settingsStore.plantLibrarySort;

  const categories: Array<PlantCategory | ''> = ['', 'vegetable', 'herb', 'fruit', 'shrub', 'tree', 'cover'];
  const families = [{ value: '', label: 'All families' }, ...Object.entries(CROP_FAMILY_CONFIG).filter(([k]) => k).map(([v, c]) => ({ value: v, label: c.label }))];
  const PLANT_ICON_OPTIONS = ['🌱', '🥬', '🥕', '🍅', '🍓', '🍑', '🌻', '🌿'];

  let filterConfidence: '' | 'low' | 'medium' | 'high' = '';

  const CONFIDENCE_STYLE: Record<string, string> = {
    low: 'background:#f9930020;color:#b35200',
    medium: 'background:#1a6eb520;color:#1a5fa0',
    high: 'background:#2a7d4f20;color:#1e6040',
  };

  $: filtered = plants.filter(p => {
    if (search && !p.name.toLowerCase().includes(search.toLowerCase()) &&
        !p.description.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterCategory && p.category !== filterCategory) return false;
    if (filterFamily && p.cropFamily !== filterFamily) return false;
    if (filterPerennial === 'true' && !p.isPerennial) return false;
    if (filterPerennial === 'false' && p.isPerennial) return false;
    if (filterPlantType && p.plantType !== filterPlantType) return false;
    if (filterZone && !p.usdaZones.includes(parseInt(filterZone))) return false;
    if (filterConfidence && p.sourceConfidence !== filterConfidence) return false;
    return true;
  });

  // Sort filtered plants using the persisted sort setting
  $: sortedPlants = sortPlants(filtered, sortBy);

  $: guideTimeline = selected ? buildPlantGuideTimeline(selected) : [];
  $: guideMatrix = selected ? buildPlantGuideMatrix(selected) : [];
  $: guideDecisionCards = selected ? buildPlantDecisionCards(selected) : [];

  function setSort(sort: PlantLibrarySort) {
    settingsStore.setPlantLibrarySort(sort);
  }

  let loadSource: 'network' | 'cache' | 'none' = 'network';
  let loadStale = false;

  onMount(() => { void loadInitial(); });

  async function loadInitial() {
    if ($plantStore.loaded) { plants = $plantStore.plants; return; }
    const result = await loadPlants(() => api.plants.list(), { maxAgeMs: 1000 * 60 * 60 * 24 });
    plants = result.plants;
    loadSource = result.source;
    loadStale = result.stale;
    plantStore.set({ plants, loaded: true });

    // M3: contextual shortcut intents dispatched from the global layout
    const onCreatePlant = () => { showAddForm = true; };
    const onFocusSearch = () => { searchEl?.focus(); };
    window.addEventListener('gp:create-plant', onCreatePlant);
    window.addEventListener('gp:focus-search', onFocusSearch);
    return () => {
      window.removeEventListener('gp:create-plant', onCreatePlant);
      window.removeEventListener('gp:focus-search', onFocusSearch);
    };
  }

  function openPlantCare() {
    showCareModal = true;
  }

  function openModalWithFocus() {
    showCareModal = true;
  }

  function companion(slug: string): PlantTemplate | undefined {
    return plants.find(p => p.slug === slug);
  }

  // Add custom plant form
  let newPlant: {
    name: string;
    emoji: string;
    category: PlantCategory;
    cropFamily: CropFamily;
    cultivar: string;
    description: string;
    successionIntervalDays: number | null;
    frostToleranceC: number | null;
    heatToleranceC: number | null;
    storageLifeDays: number | null;
    sourceName: string;
    sourceUrl: string;
    sourceConfidence: 'low' | 'medium' | 'high';
    sourceLastVerified: string;
    isPerennial: boolean;
  } = {
    name: '',
    emoji: '🌱',
    category: 'vegetable',
    cropFamily: '',
    cultivar: '',
    description: '',
    successionIntervalDays: null,
    frostToleranceC: null,
    heatToleranceC: null,
    storageLifeDays: null,
    sourceName: '',
    sourceUrl: '',
    sourceConfidence: 'medium',
    sourceLastVerified: '',
    isPerennial: false,
  };
  async function addCustomPlant() {
    try {
      const created = await api.plants.create({
        ...newPlant,
        usdaZones: [],
        spread: { seedling: 4, midlife: 8, mature: 12 },
      });
      plants = [...plants, created];
      plantStore.set({ plants, loaded: true });
      showAddForm = false;
      newPlant = {
        name: '',
        emoji: '🌱',
        category: 'vegetable',
        cropFamily: '',
        cultivar: '',
        description: '',
        successionIntervalDays: null,
        frostToleranceC: null,
        heatToleranceC: null,
        storageLifeDays: null,
        sourceName: '',
        sourceUrl: '',
        sourceConfidence: 'medium',
        sourceLastVerified: '',
        isPerennial: false,
      };
      toast('Plant added', 'success');
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    }
  }

  async function deletePlant(p: PlantTemplate) {
    if (!p.userId || !confirm(`Delete "${p.name}"?`)) return;
    await api.plants.delete(p.id);
    plants = plants.filter(x => x.id !== p.id);
    if (selected?.id === p.id) selected = null;
    toast('Plant deleted', 'success');
  }
</script>

<div class="page-header">
  <h1>Plant Library</h1>
  {#if loadSource === 'cache'}
    <span class="cache-badge" data-testid="plant-source-badge" title="Loaded from local cache — API unreachable">{loadStale ? 'Offline (cached)' : 'Cached'}</span>
  {/if}
  <div class="view-toggle" role="tablist" aria-label="Library view">
    <button class="btn btn-ghost btn-sm" class:is-active={view === 'cards'} onclick={() => view = 'cards'} aria-pressed={view === 'cards'}>Plants</button>
    <button class="btn btn-ghost btn-sm" class:is-active={view === 'species'} onclick={() => view = 'species'} aria-pressed={view === 'species'}>Species Index</button>
  </div>
  <button class="btn btn-ghost btn-sm" class:is-active={bulkMode} onclick={toggleBulkMode} aria-pressed={bulkMode}>☑ Bulk</button>
  <button class="btn btn-primary" onclick={() => showAddForm = !showAddForm}>+ Custom plant</button>
</div>

<!-- Active filter chips -->
{#if view === 'cards' && (filterCategory || filterFamily || filterPerennial || filterPlantType || filterZone || filterConfidence || search)}
  <div class="filter-chips">
    {#if search}<FilterChip label="Search" value="search" count={null} onRemove={() => search = ''} />{/if}
    {#if filterCategory}<FilterChip label="Category" value="cat" count={null} onRemove={() => filterCategory = ''} />{/if}
    {#if filterFamily}<FilterChip label="Family" value="fam" count={null} onRemove={() => filterFamily = ''} />{/if}
    {#if filterPerennial}<FilterChip label={filterPerennial === 'true' ? 'Perennial' : 'Annual'} value="per" count={null} onRemove={() => filterPerennial = ''} />{/if}
    {#if filterPlantType}<FilterChip label={filterPlantType} value="type" count={null} onRemove={() => filterPlantType = ''} />{/if}
    {#if filterZone}<FilterChip label={`Zone ${filterZone}`} value="zone" count={null} onRemove={() => filterZone = ''} />{/if}
    {#if filterConfidence}<FilterChip label={`${filterConfidence} confidence`} value="conf" count={null} onRemove={() => filterConfidence = ''} />{/if}
    <button class="btn btn-ghost btn-sm" onclick={() => { search=''; filterCategory=''; filterFamily=''; filterPerennial=''; filterPlantType=''; filterZone=''; filterConfidence=''; }}>Clear all</button>
  </div>
{/if}

<!-- Add form -->
{#if showAddForm}
  <div class="add-form card" style="margin: 0 20px 12px;">
    <div style="display:grid; grid-template-columns: 60px 1fr 1fr 1fr 1fr; gap:8px; align-items:end">
      <div style="grid-column:1/3">
        <IconPicker bind:value={newPlant.emoji} label="Plant icon" options={PLANT_ICON_OPTIONS} helpText="Pick a visible icon for the plant card." />
      </div>
      <div><span class="label">Name *</span><input bind:value={newPlant.name} placeholder="Plant name"/></div>
      <div><span class="label">Category</span>
        <select bind:value={newPlant.category}>
          {#each categories.filter(Boolean) as c}<option value={c}>{c}</option>{/each}
        </select>
      </div>
      <div><span class="label">Crop family</span>
        <select bind:value={newPlant.cropFamily}>
          {#each families as f}<option value={f.value}>{f.label}</option>{/each}
        </select>
      </div>
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={newPlant.isPerennial}/> Perennial
      </label>
    </div>
    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap:8px; align-items:end; margin-top:8px">
      <div><span class="label">Cultivar</span><input bind:value={newPlant.cultivar} placeholder="Roma, Red Russian, etc."/></div>
      <div><span class="label">Succession interval (days)</span><input type="number" bind:value={newPlant.successionIntervalDays}/></div>
      <div><span class="label">Frost tolerance (C)</span><input type="number" step="0.5" bind:value={newPlant.frostToleranceC}/></div>
      <div><span class="label">Heat tolerance (C)</span><input type="number" step="0.5" bind:value={newPlant.heatToleranceC}/></div>
    </div>
    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap:8px; align-items:end; margin-top:8px">
      <div><span class="label">Storage life (days)</span><input type="number" bind:value={newPlant.storageLifeDays}/></div>
      <div><span class="label">Source name</span><input bind:value={newPlant.sourceName} placeholder="Extension office, seed packet, etc."/></div>
      <div><span class="label">Source URL</span><input bind:value={newPlant.sourceUrl} type="url" placeholder="https://..."/></div>
      <div><span class="label">Source confidence</span>
        <select bind:value={newPlant.sourceConfidence}>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
        </select>
      </div>
      <div><span class="label">Last verified</span><input type="date" bind:value={newPlant.sourceLastVerified}/></div>
    </div>
    <div style="margin-top:8px"><span class="label">Description</span><input bind:value={newPlant.description} style="width:100%"/></div>
    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn btn-primary" onclick={addCustomPlant} disabled={!newPlant.name}>Add plant</button>
      <button class="btn btn-ghost" onclick={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="library-layout page-body">
  <!-- Filters -->
  <div class="filters">
    <input bind:this={searchEl} bind:value={search} placeholder="Search plants…" style="flex:1"/>
    <select bind:value={filterCategory}>
      {#each categories as c}<option value={c}>{c || 'All categories'}</option>{/each}
    </select>
    <select bind:value={filterFamily}>
      {#each families as f}<option value={f.value}>{f.label}</option>{/each}
    </select>
    <select bind:value={filterPerennial}>
      <option value="">Annual + Perennial</option>
      <option value="false">Annual only</option>
      <option value="true">Perennial only</option>
    </select>
    <select bind:value={filterPlantType}>
      <option value="">All plant types</option>
      <option value="annual">Annual</option>
      <option value="perennial">Perennial</option>
      <option value="shrub">Shrub</option>
      <option value="tree">Tree</option>
      <option value="vine">Vine</option>
      <option value="groundcover">Groundcover</option>
    </select>
    <select bind:value={filterZone}>
      <option value="">All zones</option>
      {#each [3,4,5,6,7,8,9,10,11] as z}<option value={z}>Zone {z}</option>{/each}
    </select>
    <select bind:value={filterConfidence}>
      <option value="">All sources</option>
      <option value="high">High confidence</option>
      <option value="medium">Medium confidence</option>
      <option value="low">Low confidence</option>
    </select>
    <div class="sort-controls" style="display:flex;gap:6px;align-items:center;margin-left:auto">
      <span class="text-soft" style="font-size:12px">Sort:</span>
      <button
        class="btn btn-ghost btn-sm"
        class:is-active={sortBy === 'name-asc'}
        onclick={() => setSort('name-asc')}
        aria-label="Sort by name A-Z"
        aria-pressed={sortBy === 'name-asc'}
      >
        Name ↑
      </button>
      <button
        class="btn btn-ghost btn-sm"
        class:is-active={sortBy === 'name-desc'}
        onclick={() => setSort('name-desc')}
        aria-label="Sort by name Z-A"
        aria-pressed={sortBy === 'name-desc'}
      >
        Name ↓
      </button>
      <button
        class="btn btn-ghost btn-sm"
        class:is-active={sortBy === 'days-asc'}
        onclick={() => setSort('days-asc')}
        aria-label="Sort by days to maturity ascending"
        aria-pressed={sortBy === 'days-asc'}
      >
        Days ↑
      </button>
      <button
        class="btn btn-ghost btn-sm"
        class:is-active={sortBy === 'days-desc'}
        onclick={() => setSort('days-desc')}
        aria-label="Sort by days to maturity descending"
        aria-pressed={sortBy === 'days-desc'}
      >
        Days ↓
      </button>
    </div>
    <span class="text-soft" style="font-size:12px;white-space:nowrap">{filtered.length} plants</span>
  </div>

  <div class="library-body">
    {#if view === 'cards'}

    <!-- Bulk action bar -->
    {#if bulkMode}
      <div class="bulk-bar">
        <span class="bulk-count">{selectedIds.size} selected</span>
        <button class="btn btn-ghost btn-sm" onclick={bulkAddToGarden} disabled={selectedIds.size === 0}>🏡 Add to garden</button>
        <button class="btn btn-danger btn-sm" onclick={bulkDelete} disabled={selectedIds.size === 0}>🗑 Delete</button>
        <button class="btn btn-ghost btn-sm" onclick={clearSelection} disabled={selectedIds.size === 0}>Clear</button>
        <span style="margin-left:auto"></span>
        <button class="btn btn-ghost btn-sm" onclick={toggleBulkMode}>Exit bulk</button>
      </div>
    {/if}

    <!-- Plant grid (passport cards) -->
    <div class="plant-grid">
      {#each sortedPlants as plant (plant.id)}
        <div class="plant-cell" class:bulk-mode={bulkMode}>
          {#if bulkMode}
            <input
              type="checkbox"
              class="plant-checkbox"
              checked={selectedIds.has(plant.id)}
              onchange={() => togglePlantSelection(plant.id)}
              aria-label={`Select ${plant.name}`}
            />
          {/if}
          <PlantPassportCard
            plant={plant}
            selected={selected?.id === plant.id}
            onSelect={(p) => selected = p}
          />
        </div>
      {/each}
      {#if sortedPlants.length === 0}
        <EmptyState title="No plants found" message="Try adjusting your filters or search query." icon="🔍" />
      {/if}
    </div>

    <!-- Plant detail -->
    {#if selected}
      <PlantDetailTabs
        plant={selected}
        companion={companion}
        onCareGuide={openModalWithFocus}
        onDelete={() => deletePlant(selected!)}
      />
      {#if selected.userId}
        <PlantActionToolbar
          onAddToGarden={() => toast('Add to garden — coming soon', 'info')}
          onCareReminder={() => toast('Care reminder — coming soon', 'info')}
          onCareGuide={openModalWithFocus}
          onExport={() => toast('Export — coming soon', 'info')}
        />
      {/if}
    {:else}
      <div class="detail-empty">Select a plant to see details</div>
    {/if}
    {:else}
      <!-- Species Index: botanical taxonomy grouped by genus -->
      <div class="species-index">
        {#if taxonomy === null}
          <div class="detail-empty">Loading taxonomy…</div>
        {:else if taxonomy.genera.length === 0}
          <div class="detail-empty">No species with botanical names yet.</div>
        {:else}
          <div class="species-summary">
            {taxonomy.withTaxonomy} of {taxonomy.total} plants have botanical names ·
            {taxonomy.genera.length} genera · {taxonomy.families.length} families
          </div>
          {#each familyGroups as fg}
            <section class="family-group">
              <h2 class="family-title">
                <span class="family-dot" style="background:{fg.familyColor}"></span>
                <span class="family-name">{fg.familyLabel}</span>
                <span class="family-count">{fg.genera.reduce((n, g) => n + g.speciesCount, 0)} species</span>
              </h2>
              {#each fg.genera as g}
                <section class="genus-group">
                  <h3 class="genus-title"><span class="genus-name">{g.genus}</span>
                    <span class="genus-count">{g.speciesCount} {g.speciesCount === 1 ? 'species' : 'species'}</span>
                  </h3>
                  <div class="species-grid">
                    {#each g.plants as sp}
                      <button class="species-chip" onclick={() => { selected = plants.find(p => p.id === sp.id) ?? null; view = 'cards'; }}>
                        <span class="species-emoji">{sp.emoji}</span>
                        <span class="species-text">
                          <span class="species-common">{sp.name}</span>
                          <span class="species-binom"><em>{sp.binomial}</em> · {sp.plantType}</span>
                        </span>
                      </button>
                    {/each}
                  </div>
                </section>
              {/each}
            </section>
          {/each}
        {/if}
      </div>
    {/if}
  </div>
</div>

<PlantCareModal plant={selected} bind:open={showCareModal} />

<style>
  .library-layout { display: flex; flex-direction: column; gap: 14px; overflow: hidden; }
  .filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .library-body { display: flex; gap: 16px; flex: 1; overflow: hidden; min-height: 0; flex-wrap: wrap; align-content: flex-start; }

  /* Plant grid (passport cards) */
  .plant-grid {
    flex: 1 1 340px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 10px;
    overflow-y: auto;
    align-content: flex-start;
    padding: 2px;
  }
  .plant-cell { position: relative; }
  .plant-checkbox {
    position: absolute;
    top: 10px; left: 10px;
    z-index: 2;
    width: 16px; height: 16px;
    accent-color: var(--accent);
  }

  /* Bulk action bar */
  .bulk-bar {
    flex: 1 1 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--bg-raised);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow-sm);
  }
  .bulk-count { font-size: 13px; font-weight: 700; color: var(--text); }

  /* Filter chips bar */
  .filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin: 0 20px;
  }

  /* Sort controls */
  .sort-controls .btn {
    padding: 4px 10px;
    font-size: 11px;
  }
  .sort-controls .btn.is-active {
    background: var(--accent);
    color: var(--accent-fg);
    border-color: var(--accent);
  }

  .detail-empty { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-soft); font-size: 14px; }
  .text-soft { color: var(--text-soft); }

  /* View toggle (Plants / Species Index) */
  .view-toggle { display: flex; gap: 4px; margin-left: auto; }
  .view-toggle .btn.is-active { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }

  /* Species Index */
  .species-index { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; }
  .species-summary { font-size: 12.5px; color: var(--text-soft); padding: 4px 2px; }
  .family-group {
    background: var(--bg-inset);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .family-title { display: flex; align-items: center; gap: 10px; margin: 0; }
  .family-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
  .family-name { font-size: 19px; font-weight: 800; color: var(--text); }
  .family-count { font-size: 11.5px; color: var(--text-soft); font-weight: 600; }
  .genus-group { background: var(--bg-raised); border: 1px solid var(--border); border-radius: 18px; padding: 12px 14px; }
  .genus-title { display: flex; align-items: baseline; gap: 10px; margin: 0 0 10px; }
  .genus-name { font-size: 17px; font-weight: 700; font-style: italic; color: var(--text); }
  .genus-count { font-size: 11.5px; color: var(--text-soft); }
  .species-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
  .species-chip {
    display: flex; align-items: center; gap: 10px; text-align: left;
    padding: 8px 10px; border-radius: 12px; border: 1px solid var(--border);
    background: var(--bg); cursor: pointer; transition: all var(--transition);
  }
  .species-chip:hover { border-color: var(--accent); transform: translateY(-1px); box-shadow: var(--shadow-sm); }
  .species-emoji { font-size: 22px; flex-shrink: 0; }
  .species-text { display: flex; flex-direction: column; min-width: 0; }
  .species-common { font-size: 13px; font-weight: 600; }
  .species-binom { font-size: 11.5px; color: var(--text-soft); font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>