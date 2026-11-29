<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import type { PreservationBatch, PreservationInventoryItem } from '$lib/types.js';

  let batches: PreservationBatch[] = [];
  let inventory: PreservationInventoryItem[] = [];
  let activeTab: 'log' | 'pantry' = 'log';
  let showBatchForm = false;
  let showInventoryForm = false;

  const METHOD_ICONS: Record<string, string> = {
    water_bath_canning: '🫙', pressure_canning: '♨️', fermenting: '🧫',
    dehydrating: '☀️', freezing: '🧊', smoking: '💨', pickling: '🥒',
    infusing: '🌿', other: '📦',
  };

  const STORAGE_ICONS: Record<string, string> = { pantry: '🏠', cellar: '🕳️', freezer: '🧊', fridge: '❄️', counter: '🍽' };

  let newBatch = {
    batchDate: new Date().toISOString().slice(0, 10),
    method: 'water_bath_canning', produceName: '', recipeName: '',
    recipeSource: '', totalProduceLbs: null as number | null,
    numContainers: 0, containerSize: 'pint',
    processingTimeMin: null as number | null,
    processingPressurePsi: null as number | null,
    sealFailures: 0, bestByDate: '', storageLocation: 'pantry', notes: '',
  };

  let newInventory = {
    itemName: '', quantityRemaining: 1, containerSize: 'pint',
    bestByDate: '', storageLocation: 'pantry', condition: 'sealed', notes: '',
  };

  let filterMethod = '';
  let filterLocation = '';

  onMount(load);

  async function load() {
    [batches, inventory] = await Promise.all([
      api.preservation.batches.list(),
      api.preservation.inventory.list(),
    ]);
  }

  async function createBatch() {
    if (!newBatch.produceName) return;
    const batch = await api.preservation.batches.create(newBatch);
    batches = [batch, ...batches];
    // Reload inventory since batch creation auto-adds an entry
    inventory = await api.preservation.inventory.list();
    showBatchForm = false;
    newBatch = { ...newBatch, produceName: '', recipeName: '', totalProduceLbs: null, numContainers: 0, sealFailures: 0, bestByDate: '', notes: '' };
    toast(`Batch logged — ${batch.numContainers} containers`, 'success');
  }

  async function createInventory() {
    if (!newInventory.itemName) return;
    const item = await api.preservation.inventory.create(newInventory);
    inventory = [...inventory, item];
    showInventoryForm = false;
    newInventory = { itemName: '', quantityRemaining: 1, containerSize: 'pint', bestByDate: '', storageLocation: 'pantry', condition: 'sealed', notes: '' };
    toast('Item added to pantry', 'success');
  }

  async function updateQty(item: PreservationInventoryItem, delta: number) {
    const newQty = Math.max(0, item.quantityRemaining + delta);
    const updated = await api.preservation.inventory.update(item.id, {
      quantityRemaining: newQty,
      condition: newQty === 0 ? 'used_up' : item.condition,
    });
    inventory = inventory.map(i => i.id === item.id ? updated : i);
  }

  async function deleteBatch(id: number) {
    if (!confirm('Delete this preservation batch?')) return;
    await api.preservation.batches.delete(id);
    batches = batches.filter(b => b.id !== id);
    toast('Batch deleted', 'success');
  }

  async function deleteInventory(id: number) {
    await api.preservation.inventory.delete(id);
    inventory = inventory.filter(i => i.id !== id);
  }

  $: filteredBatches = batches.filter(b =>
    (!filterMethod || b.method === filterMethod)
  );

  $: filteredInventory = inventory.filter(i =>
    (!filterLocation || i.storageLocation === filterLocation)
  );

  $: totalContainers = inventory.reduce((s, i) => s + i.quantityRemaining, 0);
  $: expiringSoon = inventory.filter(i => {
    if (!i.bestByDate) return false;
    const days = Math.ceil((new Date(i.bestByDate).getTime() - Date.now()) / 86400000);
    return days <= 90 && days >= 0;
  }).length;

  // Group inventory by storage location
  $: inventoryByLocation = filteredInventory.reduce((map, item) => {
    const loc = item.storageLocation;
    if (!map.has(loc)) map.set(loc, []);
    map.get(loc)!.push(item);
    return map;
  }, new Map<string, PreservationInventoryItem[]>());
</script>

<div class="page-header">
  <h1>🫙 Food Preservation</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-secondary" on:click={() => { showInventoryForm = !showInventoryForm; activeTab = 'pantry'; }}>+ Pantry Item</button>
    <button class="btn btn-primary" on:click={() => { showBatchForm = !showBatchForm; activeTab = 'log'; }}>+ Log Batch</button>
  </div>
</div>

<!-- Stats -->
<div style="display:flex;gap:12px;padding:0 20px 12px;flex-wrap:wrap">
  <div class="stat-card"><div class="stat-val">{batches.length}</div><div class="stat-label">Total Batches</div></div>
  <div class="stat-card"><div class="stat-val">{batches.reduce((s,b)=>s+b.numContainers,0)}</div><div class="stat-label">Containers Made</div></div>
  <div class="stat-card"><div class="stat-val">{totalContainers}</div><div class="stat-label">In Stock</div></div>
  {#if expiringSoon > 0}
    <div class="stat-card" style="border-color:var(--warning,#e67e22)">
      <div class="stat-val" style="color:var(--warning,#e67e22)">{expiringSoon}</div>
      <div class="stat-label">Expiring in 90 days</div>
    </div>
  {/if}
</div>

<!-- Tabs -->
<div style="display:flex;padding:0 20px 12px;border-bottom:1px solid var(--border)">
  <button class="tab-btn" class:active={activeTab === 'log'} on:click={() => activeTab = 'log'}>📋 Batch Log</button>
  <button class="tab-btn" class:active={activeTab === 'pantry'} on:click={() => activeTab = 'pantry'}>🏠 Pantry Inventory</button>
</div>

<!-- Log Batch Form -->
{#if showBatchForm && activeTab === 'log'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Preservation Batch</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div><span class="label">Date</span><input type="date" bind:value={newBatch.batchDate} style="width:100%"/></div>
    <div>
      <span class="label">Method</span>
      <select bind:value={newBatch.method} style="width:100%">
        {#each Object.entries(METHOD_ICONS) as [v, icon]}
          <option value={v}>{icon} {v.replace(/_/g,' ')}</option>
        {/each}
      </select>
    </div>
    <div style="grid-column:3/5"><span class="label">Produce *</span><input bind:value={newBatch.produceName} placeholder="Roma Tomatoes, Green Beans, Cucumbers…" style="width:100%"/></div>
    <div style="grid-column:1/3"><span class="label">Recipe Name</span><input bind:value={newBatch.recipeName} placeholder="Ball Blue Book recipe, Fermented dills…" style="width:100%"/></div>
    <div style="grid-column:3/5"><span class="label">Recipe Source</span><input bind:value={newBatch.recipeSource} placeholder="Ball Blue Book p.42, NCHFP…" style="width:100%"/></div>
    <div><span class="label">Total Produce (lbs)</span><input type="number" bind:value={newBatch.totalProduceLbs} min="0" step="0.1" style="width:100%"/></div>
    <div><span class="label">No. of Containers</span><input type="number" bind:value={newBatch.numContainers} min="0" style="width:100%"/></div>
    <div>
      <span class="label">Container Size</span>
      <select bind:value={newBatch.containerSize} style="width:100%">
        {#each ['half_pint','pint','quart','half_gallon','gallon','bag','tray','jar','other'] as s}
          <option value={s}>{s}</option>
        {/each}
      </select>
    </div>
    <div>
      <span class="label">Storage Location</span>
      <select bind:value={newBatch.storageLocation} style="width:100%">
        {#each Object.entries(STORAGE_ICONS) as [v, icon]}<option value={v}>{icon} {v}</option>{/each}
      </select>
    </div>
    {#if newBatch.method.includes('canning')}
      <div><span class="label">Processing Time (min)</span><input type="number" bind:value={newBatch.processingTimeMin} min="0" style="width:100%"/></div>
      {#if newBatch.method === 'pressure_canning'}
        <div><span class="label">Pressure (PSI)</span><input type="number" bind:value={newBatch.processingPressurePsi} min="0" step="0.5" style="width:100%"/></div>
      {/if}
      <div><span class="label">Seal Failures</span><input type="number" bind:value={newBatch.sealFailures} min="0" style="width:100%"/></div>
    {/if}
    <div><span class="label">Best By Date</span><input type="date" bind:value={newBatch.bestByDate} style="width:100%"/></div>
  </div>
  <div style="margin-top:8px"><span class="label">Notes</span><textarea bind:value={newBatch.notes} rows="2" style="width:100%;resize:vertical"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showBatchForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createBatch} disabled={!newBatch.produceName}>Log Batch</button>
  </div>
</div>
{/if}

<!-- Add Inventory Item Form -->
{#if showInventoryForm && activeTab === 'pantry'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Add Pantry Item</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div style="grid-column:1/3"><span class="label">Item Name *</span><input bind:value={newInventory.itemName} placeholder="Diced Tomatoes — Ball recipe…" style="width:100%"/></div>
    <div><span class="label">Quantity</span><input type="number" bind:value={newInventory.quantityRemaining} min="0" style="width:100%"/></div>
    <div>
      <span class="label">Container Size</span>
      <select bind:value={newInventory.containerSize} style="width:100%">
        {#each ['half_pint','pint','quart','half_gallon','gallon','bag','tray','jar','other'] as s}
          <option value={s}>{s}</option>
        {/each}
      </select>
    </div>
    <div>
      <span class="label">Storage</span>
      <select bind:value={newInventory.storageLocation} style="width:100%">
        {#each Object.entries(STORAGE_ICONS) as [v, icon]}<option value={v}>{icon} {v}</option>{/each}
      </select>
    </div>
    <div><span class="label">Best By</span><input type="date" bind:value={newInventory.bestByDate} style="width:100%"/></div>
  </div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showInventoryForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createInventory} disabled={!newInventory.itemName}>Add Item</button>
  </div>
</div>
{/if}

<!-- ── Batch Log Tab ───────────────────────────────────────────────────────── -->
{#if activeTab === 'log'}
<div style="padding:12px 20px">
  {#if batches.length > 1}
    <div style="display:flex;gap:8px;margin-bottom:12px;align-items:center">
      <span class="label" style="margin:0">Filter:</span>
      <select bind:value={filterMethod} style="width:auto">
        <option value="">All methods</option>
        {#each Object.entries(METHOD_ICONS) as [v, icon]}<option value={v}>{icon} {v.replace(/_/g,' ')}</option>{/each}
      </select>
    </div>
  {/if}

  {#if filteredBatches.length === 0}
    <div class="empty-state">
      <div style="font-size:3rem">🫙</div>
      <p>No batches logged yet. Start tracking your canning, fermenting, and preserving.</p>
      <button class="btn btn-primary" on:click={() => showBatchForm = true}>+ Log First Batch</button>
    </div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:8px">
      {#each filteredBatches as batch}
        <div class="card" style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:1.4rem">{METHOD_ICONS[batch.method] ?? '📦'}</span>
              <strong>{batch.produceName}</strong>
              {#if batch.recipeName}<span style="color:var(--text-secondary);font-size:0.85rem">— {batch.recipeName}</span>{/if}
            </div>
            <div style="font-size:0.85rem;color:var(--text-secondary);margin-top:2px">
              {batch.batchDate} · {batch.method.replace(/_/g,' ')} · {batch.numContainers} × {batch.containerSize}
              {#if batch.totalProduceLbs} · {batch.totalProduceLbs} lb in{/if}
              {#if batch.sealFailures > 0} · <span style="color:var(--danger,#c0392b)">{batch.sealFailures} seal failures</span>{/if}
            </div>
            {#if batch.bestByDate}<div style="font-size:0.8rem;color:var(--accent-warm);margin-top:2px">Best by: {batch.bestByDate}</div>{/if}
            {#if batch.notes}<p style="margin:4px 0 0;font-size:0.85rem">{batch.notes}</p>{/if}
          </div>
          <button class="btn btn-danger btn-sm" on:click={() => deleteBatch(batch.id)}>🗑</button>
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Pantry Inventory Tab ───────────────────────────────────────────────── -->
{#if activeTab === 'pantry'}
<div style="padding:12px 20px">
  {#if inventory.length > 1}
    <div style="display:flex;gap:8px;margin-bottom:12px;align-items:center">
      <span class="label" style="margin:0">Location:</span>
      <select bind:value={filterLocation} style="width:auto">
        <option value="">All locations</option>
        {#each Object.entries(STORAGE_ICONS) as [v, icon]}<option value={v}>{icon} {v}</option>{/each}
      </select>
    </div>
  {/if}

  {#if filteredInventory.length === 0}
    <div class="empty-state">
      <p>Pantry is empty. Log preservation batches to auto-populate, or add items manually.</p>
    </div>
  {:else}
    {#each [...inventoryByLocation] as [location, items]}
      <div style="margin-bottom:16px">
        <h3 style="margin:0 0 8px;font-size:0.9rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-secondary)">
          {STORAGE_ICONS[location] ?? '📦'} {location}
        </h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px">
          {#each items as item}
            {@const daysLeft = item.bestByDate ? Math.ceil((new Date(item.bestByDate).getTime() - Date.now()) / 86400000) : null}
            <div class="pantry-item" class:expiring={daysLeft !== null && daysLeft <= 90 && daysLeft >= 0}
              class:expired={daysLeft !== null && daysLeft < 0}>
              <div style="display:flex;justify-content:space-between;align-items:flex-start">
                <div>
                  <strong style="font-size:0.9rem">{item.itemName}</strong>
                  <div style="font-size:0.8rem;color:var(--text-secondary)">{item.containerSize}</div>
                  {#if item.bestByDate}<div style="font-size:0.75rem;color:{daysLeft !== null && daysLeft < 0 ? 'var(--danger,#c0392b)' : daysLeft !== null && daysLeft <= 90 ? 'var(--warning,#e67e22)' : 'var(--text-secondary)'}">{daysLeft !== null && daysLeft < 0 ? '⚠️ Expired' : `Best by ${item.bestByDate}`}</div>{/if}
                </div>
                <button class="btn btn-danger btn-xs" on:click={() => deleteInventory(item.id)}>×</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
                <button class="qty-btn" on:click={() => updateQty(item, -1)} disabled={item.quantityRemaining <= 0}>−</button>
                <span class="qty-val" class:zero={item.quantityRemaining === 0}>{item.quantityRemaining}</span>
                <button class="qty-btn" on:click={() => updateQty(item, 1)}>+</button>
                <span style="font-size:0.75rem;color:var(--text-secondary)">remaining</span>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {/each}
  {/if}
</div>
{/if}

<style>
  .stat-card { background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 16px;text-align:center;min-width:90px; }
  .stat-val { font-size:1.5rem;font-weight:700;color:var(--accent); }
  .stat-label { font-size:0.75rem;color:var(--text-secondary);margin-top:2px; }
  .tab-btn { background:none;border:none;border-bottom:2px solid transparent;padding:8px 16px;font-size:0.9rem;cursor:pointer;color:var(--text-secondary); }
  .tab-btn.active { color:var(--accent);border-color:var(--accent); }
  .pantry-item { background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 12px; }
  .pantry-item.expiring { border-color:var(--warning,#e67e22);background:rgba(230,126,34,0.05); }
  .pantry-item.expired { border-color:var(--danger,#c0392b);background:rgba(192,57,43,0.05); }
  .qty-btn { background:var(--surface);border:1px solid var(--border);border-radius:4px;width:24px;height:24px;font-size:1rem;cursor:pointer;display:flex;align-items:center;justify-content:center; }
  .qty-btn:disabled { opacity:0.4;cursor:default; }
  .qty-val { font-size:1.1rem;font-weight:700;min-width:24px;text-align:center; }
  .qty-val.zero { color:var(--text-secondary);opacity:0.5; }
  .empty-state { text-align:center;padding:60px 20px;color:var(--text-secondary); }
  .btn-sm { padding:3px 8px;font-size:0.8rem; }
  .btn-xs { padding:1px 6px;font-size:0.8rem; }
  .btn-danger { background:var(--danger,#c0392b);color:white;border-color:var(--danger,#c0392b); }
</style>
