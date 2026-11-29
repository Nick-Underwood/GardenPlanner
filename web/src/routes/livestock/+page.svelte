<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import type { AnimalGroup, ProductionLog, AnimalHealthRecord } from '$lib/types.js';

  let groups: AnimalGroup[] = [];
  let productionLogs: ProductionLog[] = [];
  let healthRecords: AnimalHealthRecord[] = [];
  let activeTab: 'flocks' | 'production' | 'health' = 'flocks';
  let selectedGroupId: number | null = null;
  let showGroupForm = false;
  let showProductionForm = false;
  let showHealthForm = false;
  let editGroup: AnimalGroup | null = null;

  const SPECIES_EMOJI: Record<string, string> = {
    chicken: '🐔', duck: '🦆', goose: '🪿', turkey: '🦃',
    guinea: '🐦', rabbit: '🐇', goat: '🐐', cow: '🐄',
    pig: '🐷', sheep: '🐑', other: '🐾',
  };

  const HEALTH_TYPE_ICONS: Record<string, string> = {
    vaccination: '💉', treatment: '💊', deworming: '🪱',
    injury: '🩹', illness: '🌡', wellness_check: '✅',
    weight_check: '⚖', other: '📋',
  };

  let newGroup = {
    name: '', species: 'chicken', breed: '', housingLocation: '',
    purpose: ['eggs'] as string[], approximateCount: 0, notes: '',
  };

  let newProduction = {
    groupId: 0, logDate: new Date().toISOString().slice(0, 10),
    productionType: 'eggs', quantityValue: 0, quantityUnit: 'count',
    qualityNotes: '', notes: '',
  };

  let newHealth = {
    groupId: 0 as number | null, animalId: null as number | null,
    recordDate: new Date().toISOString().slice(0, 10),
    recordType: 'wellness_check', title: '', body: '',
    medication: '', dosage: '', performedBy: 'self',
    vetName: '', nextDueDate: '', notes: '',
  };

  const PURPOSE_OPTIONS = ['eggs', 'meat', 'dual', 'breeding', 'pet'];
  const UNIT_OPTIONS: Record<string, string[]> = {
    eggs: ['count', 'dozen'], milk: ['gallon', 'liter', 'lb'],
    meat_weight: ['lb', 'kg', 'oz'], wool: ['lb', 'oz'],
    feathers: ['count'], other: ['count', 'lb'],
  };
  const tabs: Array<['flocks' | 'production' | 'health', string]> = [
    ['flocks', '🏡 Flocks'],
    ['production', '🥚 Production'],
    ['health', '🩺 Health'],
  ];

  onMount(load);

  async function load() {
    [groups, productionLogs, healthRecords] = await Promise.all([
      api.livestock.groups.list(),
      api.livestock.production.list(),
      api.livestock.health.list(),
    ]);
    if (!selectedGroupId && groups.length > 0) selectedGroupId = groups[0].id;
  }

  async function createGroup() {
    if (!newGroup.name) return;
    const g = await api.livestock.groups.create(newGroup);
    groups = [...groups, g];
    showGroupForm = false;
    newGroup = { name: '', species: 'chicken', breed: '', housingLocation: '', purpose: ['eggs'], approximateCount: 0, notes: '' };
    selectedGroupId = g.id;
    toast(`${g.name} flock created`, 'success');
  }

  async function updateGroup() {
    if (!editGroup) return;
    const updated = await api.livestock.groups.update(editGroup.id, editGroup);
    groups = groups.map(g => g.id === editGroup!.id ? updated : g);
    editGroup = null;
    toast('Flock updated', 'success');
  }

  async function deleteGroup(group: AnimalGroup) {
    if (!confirm(`Delete "${group.name}" flock and all its records? This cannot be undone.`)) return;
    await api.livestock.groups.delete(group.id);
    groups = groups.filter(g => g.id !== group.id);
    if (selectedGroupId === group.id) selectedGroupId = groups[0]?.id ?? null;
    toast('Flock deleted', 'success');
  }

  async function logProduction() {
    if (!newProduction.groupId || newProduction.quantityValue < 0) return;
    const log = await api.livestock.production.create(newProduction);
    productionLogs = [log, ...productionLogs];
    showProductionForm = false;
    newProduction = { ...newProduction, quantityValue: 0, qualityNotes: '', notes: '', logDate: new Date().toISOString().slice(0, 10) };
    toast('Production logged', 'success');
  }

  async function logHealth() {
    if (!newHealth.title || (!newHealth.groupId && !newHealth.animalId)) return;
    const record = await api.livestock.health.create(newHealth);
    healthRecords = [record, ...healthRecords];
    showHealthForm = false;
    newHealth = { ...newHealth, title: '', body: '', medication: '', dosage: '', nextDueDate: '' };
    toast('Health record saved', 'success');
  }

  async function deleteProduction(id: number) {
    await api.livestock.production.delete(id);
    productionLogs = productionLogs.filter(l => l.id !== id);
  }

  async function deleteHealth(id: number) {
    await api.livestock.health.delete(id);
    healthRecords = healthRecords.filter(r => r.id !== id);
  }

  function togglePurpose(p: string) {
    if (newGroup.purpose.includes(p)) {
      newGroup.purpose = newGroup.purpose.filter(x => x !== p);
    } else {
      newGroup.purpose = [...newGroup.purpose, p];
    }
  }

  $: filteredProduction = selectedGroupId
    ? productionLogs.filter(l => l.groupId === selectedGroupId)
    : productionLogs;

  $: filteredHealth = selectedGroupId
    ? healthRecords.filter(r => r.groupId === selectedGroupId || r.groupId === null)
    : healthRecords;

  $: todayEggs = filteredProduction
    .filter(l => l.logDate === new Date().toISOString().slice(0, 10) && l.productionType === 'eggs')
    .reduce((s, l) => s + l.quantityValue, 0);

  $: weekEggs = (() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 7);
    const cutStr = cutoff.toISOString().slice(0, 10);
    return filteredProduction
      .filter(l => l.logDate >= cutStr && l.productionType === 'eggs')
      .reduce((s, l) => s + l.quantityValue, 0);
  })();
</script>

<div class="page-header">
  <h1>🐔 Livestock</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-secondary" on:click={() => { showHealthForm = !showHealthForm; activeTab = 'health'; }}>+ Health Record</button>
    <button class="btn btn-secondary" on:click={() => { showProductionForm = !showProductionForm; activeTab = 'production'; }}>+ Production</button>
    <button class="btn btn-primary" on:click={() => { showGroupForm = !showGroupForm; activeTab = 'flocks'; }}>+ Flock</button>
  </div>
</div>

<!-- Stats strip -->
{#if groups.length > 0}
<div style="display:flex;gap:12px;padding:0 20px 12px;flex-wrap:wrap">
  <div class="stat-card">
    <div class="stat-val">{groups.length}</div>
    <div class="stat-label">Flocks</div>
  </div>
  <div class="stat-card">
    <div class="stat-val">{groups.reduce((s, g) => s + g.approximateCount, 0)}</div>
    <div class="stat-label">Total Birds</div>
  </div>
  <div class="stat-card">
    <div class="stat-val">{todayEggs}</div>
    <div class="stat-label">Eggs Today</div>
  </div>
  <div class="stat-card">
    <div class="stat-val">{weekEggs}</div>
    <div class="stat-label">Eggs This Week</div>
  </div>
</div>
{/if}

<!-- Flock selector tabs -->
{#if groups.length > 0}
<div style="display:flex;gap:6px;padding:0 20px 12px;flex-wrap:wrap">
  <button class="flock-tab" class:active={selectedGroupId === null}
    on:click={() => selectedGroupId = null}>All Flocks</button>
  {#each groups as g}
    <button class="flock-tab" class:active={selectedGroupId === g.id}
      on:click={() => selectedGroupId = g.id}>
      {SPECIES_EMOJI[g.species] ?? '🐾'} {g.name}
    </button>
  {/each}
</div>
{/if}

<!-- Tab navigation -->
<div style="display:flex;gap:0;padding:0 20px 12px;border-bottom:1px solid var(--border)">
  {#each tabs as [tab, label]}
    <button class="tab-btn" class:active={activeTab === tab}
      on:click={() => activeTab = tab}>
      {label}
    </button>
  {/each}
</div>

<!-- Add Flock Form -->
{#if showGroupForm && activeTab === 'flocks'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">New Flock</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
    <div><span class="label">Flock name *</span><input bind:value={newGroup.name} placeholder="Laying Hens, Meat Birds…" style="width:100%"/></div>
    <div>
      <span class="label">Species</span>
      <select bind:value={newGroup.species} style="width:100%">
        {#each Object.entries(SPECIES_EMOJI) as [s, e]}
          <option value={s}>{e} {s.charAt(0).toUpperCase() + s.slice(1)}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">Breed</span><input bind:value={newGroup.breed} placeholder="Rhode Island Red…" style="width:100%"/></div>
    <div><span class="label">Housing / Location</span><input bind:value={newGroup.housingLocation} placeholder="Coop #1, East Run…" style="width:100%"/></div>
    <div><span class="label">Approx. Count</span><input type="number" bind:value={newGroup.approximateCount} min="0" style="width:100%"/></div>
    <div>
      <span class="label">Purpose</span>
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">
        {#each PURPOSE_OPTIONS as p}
          <button class="tag" class:active={newGroup.purpose.includes(p)} on:click={() => togglePurpose(p)}>{p}</button>
        {/each}
      </div>
    </div>
  </div>
  <div style="margin-top:8px"><span class="label">Notes</span><textarea bind:value={newGroup.notes} rows="2" style="width:100%;resize:vertical"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showGroupForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createGroup} disabled={!newGroup.name}>Create Flock</button>
  </div>
</div>
{/if}

<!-- Add Production Log Form -->
{#if showProductionForm && activeTab === 'production'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Production</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;align-items:end">
    <div>
      <span class="label">Flock *</span>
      <select bind:value={newProduction.groupId} style="width:100%">
        <option value={0} disabled>Select flock…</option>
        {#each groups as g}
          <option value={g.id}>{SPECIES_EMOJI[g.species] ?? '🐾'} {g.name}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">Date</span><input type="date" bind:value={newProduction.logDate} style="width:100%"/></div>
    <div>
      <span class="label">Type</span>
      <select bind:value={newProduction.productionType} style="width:100%"
        on:change={() => { newProduction.quantityUnit = (UNIT_OPTIONS[newProduction.productionType] ?? ['count'])[0]; }}>
        {#each [['eggs','🥚 Eggs'],['milk','🥛 Milk'],['meat_weight','🥩 Meat Weight'],['wool','🐑 Wool'],['feathers','🪶 Feathers'],['other','Other']] as [v, l]}
          <option value={v}>{l}</option>
        {/each}
      </select>
    </div>
    <div style="display:flex;gap:4px">
      <div style="flex:1"><span class="label">Qty</span><input type="number" bind:value={newProduction.quantityValue} min="0" step="0.1" style="width:100%"/></div>
      <div style="flex:1">
        <span class="label">Unit</span>
        <select bind:value={newProduction.quantityUnit} style="width:100%">
          {#each (UNIT_OPTIONS[newProduction.productionType] ?? ['count']) as u}
            <option value={u}>{u}</option>
          {/each}
        </select>
      </div>
    </div>
  </div>
  <div style="margin-top:8px"><span class="label">Quality notes</span><input bind:value={newProduction.qualityNotes} placeholder="2 soft shell, double yolk…" style="width:100%"/></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showProductionForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={logProduction} disabled={!newProduction.groupId || newProduction.quantityValue < 0}>Log</button>
  </div>
</div>
{/if}

<!-- Add Health Record Form -->
{#if showHealthForm && activeTab === 'health'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">New Health Record</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div>
      <span class="label">Flock</span>
      <select bind:value={newHealth.groupId} style="width:100%">
        <option value={null}>— All / Farm-wide —</option>
        {#each groups as g}
          <option value={g.id}>{SPECIES_EMOJI[g.species] ?? '🐾'} {g.name}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">Date</span><input type="date" bind:value={newHealth.recordDate} style="width:100%"/></div>
    <div>
      <span class="label">Type</span>
      <select bind:value={newHealth.recordType} style="width:100%">
        {#each Object.entries(HEALTH_TYPE_ICONS) as [v, icon]}
          <option value={v}>{icon} {v.replace('_', ' ')}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">Next due date</span><input type="date" bind:value={newHealth.nextDueDate} style="width:100%"/></div>
    <div style="grid-column:1/-1"><span class="label">Title *</span><input bind:value={newHealth.title} placeholder="Annual vaccination, Injury on left leg…" style="width:100%"/></div>
    <div style="grid-column:1/3"><span class="label">Medication</span><input bind:value={newHealth.medication} placeholder="Ivermectin, VetRx…" style="width:100%"/></div>
    <div><span class="label">Dosage</span><input bind:value={newHealth.dosage} placeholder="0.5 ml per bird…" style="width:100%"/></div>
    <div><span class="label">Performed by</span><input bind:value={newHealth.performedBy} placeholder="self / vet name…" style="width:100%"/></div>
  </div>
  <div style="margin-top:8px"><span class="label">Notes / Observations</span><textarea bind:value={newHealth.body} rows="3" style="width:100%;resize:vertical" placeholder="Describe symptoms, treatment steps, outcome…"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showHealthForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={logHealth} disabled={!newHealth.title}>Save Record</button>
  </div>
</div>
{/if}

<!-- ── Flocks Tab ─────────────────────────────────────────────────────────── -->
{#if activeTab === 'flocks'}
<div style="padding:12px 20px">
  {#if groups.length === 0}
    <div class="empty-state">
      <div style="font-size:3rem">🐔</div>
      <p>No flocks yet. Add your first flock to start tracking production and health.</p>
      <button class="btn btn-primary" on:click={() => showGroupForm = true}>+ Add Flock</button>
    </div>
  {:else}
    <div class="card-grid">
      {#each groups.filter(g => !selectedGroupId || g.id === selectedGroupId) as group}
        {#if editGroup?.id === group.id}
          <div class="card">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <div><span class="label">Name</span><input bind:value={editGroup.name} style="width:100%"/></div>
              <div><span class="label">Housing</span><input bind:value={editGroup.housingLocation} style="width:100%"/></div>
              <div><span class="label">Count</span><input type="number" bind:value={editGroup.approximateCount} min="0" style="width:100%"/></div>
              <div><span class="label">Notes</span><input bind:value={editGroup.notes} style="width:100%"/></div>
            </div>
            <div style="display:flex;gap:6px;margin-top:8px;justify-content:flex-end">
              <button class="btn btn-secondary btn-sm" on:click={() => editGroup = null}>Cancel</button>
              <button class="btn btn-primary btn-sm" on:click={updateGroup}>Save</button>
            </div>
          </div>
        {:else}
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start">
              <div>
                <div style="font-size:2rem">{SPECIES_EMOJI[group.species] ?? '🐾'}</div>
                <strong>{group.name}</strong>
                <div style="color:var(--text-secondary);font-size:0.85rem">{group.breed || group.species} · {group.approximateCount} birds</div>
                {#if group.housingLocation}<div style="font-size:0.8rem;color:var(--text-secondary)">📍 {group.housingLocation}</div>{/if}
                <div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap">
                  {#each (group.purpose ?? []) as p}
                    <span class="badge">{p}</span>
                  {/each}
                </div>
              </div>
              <div style="display:flex;gap:4px">
                <button class="btn btn-secondary btn-sm" on:click={() => editGroup = { ...group }}>✏️</button>
                <button class="btn btn-danger btn-sm" on:click={() => deleteGroup(group)}>🗑</button>
              </div>
            </div>
            {#if group.notes}<p style="margin:8px 0 0;font-size:0.85rem;color:var(--text-secondary)">{group.notes}</p>{/if}
            <!-- Quick stats for this group -->
            <div style="display:flex;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
              <div style="font-size:0.8rem;color:var(--text-secondary)">
                🥚 <strong>{productionLogs.filter(l => l.groupId === group.id && l.productionType === 'eggs').reduce((s,l) => s + l.quantityValue, 0)}</strong> total eggs
              </div>
              <div style="font-size:0.8rem;color:var(--text-secondary)">
                🩺 <strong>{healthRecords.filter(r => r.groupId === group.id).length}</strong> health records
              </div>
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Production Tab ─────────────────────────────────────────────────────── -->
{#if activeTab === 'production'}
<div style="padding:12px 20px">
  {#if filteredProduction.length === 0}
    <div class="empty-state">
      <p>No production logs yet. Start logging egg counts, milk yield, and more.</p>
    </div>
  {:else}
    <table class="data-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Flock</th>
          <th>Type</th>
          <th>Quantity</th>
          <th>Quality Notes</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {#each filteredProduction as log}
          <tr>
            <td>{log.logDate}</td>
            <td>{groups.find(g => g.id === log.groupId)?.name ?? '—'}</td>
            <td>{log.productionType}</td>
            <td><strong>{log.quantityValue}</strong> {log.quantityUnit}</td>
            <td style="color:var(--text-secondary);font-size:0.85rem">{log.qualityNotes || '—'}</td>
            <td><button class="btn btn-danger btn-sm" on:click={() => deleteProduction(log.id)}>🗑</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>
{/if}

<!-- ── Health Tab ─────────────────────────────────────────────────────────── -->
{#if activeTab === 'health'}
<div style="padding:12px 20px">
  {#if filteredHealth.length === 0}
    <div class="empty-state">
      <p>No health records yet. Log vaccinations, treatments, and wellness checks here.</p>
    </div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:8px">
      {#each filteredHealth as record}
        <div class="card" style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:1.2rem">{HEALTH_TYPE_ICONS[record.recordType] ?? '📋'}</span>
              <strong>{record.title}</strong>
              <span class="badge">{record.recordType.replace('_', ' ')}</span>
              {#if record.groupId}<span style="color:var(--text-secondary);font-size:0.85rem">· {groups.find(g => g.id === record.groupId)?.name ?? ''}</span>{/if}
            </div>
            <div style="color:var(--text-secondary);font-size:0.85rem;margin-top:2px">{record.recordDate} · {record.performedBy}</div>
            {#if record.medication}<div style="font-size:0.85rem;margin-top:4px">💊 {record.medication} {record.dosage ? `— ${record.dosage}` : ''}</div>{/if}
            {#if record.body}<p style="margin:6px 0 0;font-size:0.85rem">{record.body}</p>{/if}
            {#if record.nextDueDate}<div style="font-size:0.8rem;color:var(--accent-warm);margin-top:4px">📅 Next due: {record.nextDueDate}</div>{/if}
          </div>
          <button class="btn btn-danger btn-sm" on:click={() => deleteHealth(record.id)}>🗑</button>
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<style>
  .stat-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 16px;
    text-align: center;
    min-width: 90px;
  }
  .stat-val { font-size: 1.5rem; font-weight: 700; color: var(--accent); }
  .stat-label { font-size: 0.75rem; color: var(--text-secondary); margin-top: 2px; }
  .flock-tab {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 4px 12px;
    font-size: 0.85rem;
    cursor: pointer;
    transition: all 0.15s;
  }
  .flock-tab:hover { background: var(--surface-hover); }
  .flock-tab.active { background: var(--accent); color: white; border-color: var(--accent); }
  .tab-btn {
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
    padding: 8px 16px;
    font-size: 0.9rem;
    cursor: pointer;
    color: var(--text-secondary);
    transition: all 0.15s;
  }
  .tab-btn.active { color: var(--accent); border-color: var(--accent); }
  .tag {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 2px 8px;
    font-size: 0.8rem;
    cursor: pointer;
  }
  .tag.active { background: var(--accent); color: white; border-color: var(--accent); }
  .card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  .badge {
    background: var(--surface-alt, var(--surface));
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 1px 7px;
    font-size: 0.75rem;
    color: var(--text-secondary);
  }
  .data-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  .data-table th { text-align: left; padding: 8px 12px; border-bottom: 2px solid var(--border); color: var(--text-secondary); font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; }
  .data-table td { padding: 8px 12px; border-bottom: 1px solid var(--border); }
  .empty-state { text-align: center; padding: 60px 20px; color: var(--text-secondary); }
  .btn-sm { padding: 3px 8px; font-size: 0.8rem; }
  .btn-danger { background: var(--danger, #c0392b); color: white; border-color: var(--danger, #c0392b); }
</style>
