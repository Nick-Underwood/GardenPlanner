<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import type { Hive, HiveInspection, HoneyHarvest, HiveTreatment, QueenEvent } from '$lib/types.js';

  let hives: Hive[] = [];
  let inspections: HiveInspection[] = [];
  let honeyHarvests: HoneyHarvest[] = [];
  let treatments: HiveTreatment[] = [];
  let queenEvents: QueenEvent[] = [];
  let selectedHiveId: number | null = null;
  let activeTab: 'hives' | 'inspections' | 'honey' | 'treatments' | 'queens' = 'hives';
  let showHiveForm = false;
  let showInspectionForm = false;
  let showHoneyForm = false;
  let showTreatmentForm = false;
  let editHive: Hive | null = null;

  // Queen color by year: 2025=white, 2026=yellow, 2027=red, 2028=green, 2029=blue
  const QUEEN_COLORS: Record<number, string> = { 5: '#f5f5f5', 0: '#f0e040', 1: '#e04040', 2: '#40a040', 3: '#4080e0', 4: '#f060f0' };
  const queenColor = (year: number | null) => year ? QUEEN_COLORS[year % 5] ?? '#ccc' : '#ccc';

  const HIVE_TYPE_ICONS: Record<string, string> = { langstroth: '📦', top_bar: '🪵', warre: '🗂', flow: '🍯', other: '🏠' };
  const STATUS_COLORS: Record<string, string> = { active: '#4a9e6b', dead: '#c0392b', absconded: '#e67e22', merged: '#8e44ad', split: '#2980b9', dormant: '#7f8c8d' };
  const tabs: Array<['hives' | 'inspections' | 'honey' | 'treatments' | 'queens', string]> = [
    ['hives', '🏡 Hives'],
    ['inspections', '🔍 Inspections'],
    ['honey', '🍯 Harvests'],
    ['treatments', '💊 Treatments'],
    ['queens', '👑 Queens'],
  ];

  let newHive = { name: '', locationDescription: '', hiveType: 'langstroth', acquisitionSource: '', numBoxes: 1, notes: '' };

  let newInspection = {
    hiveId: 0, inspectionDate: new Date().toISOString().slice(0, 10),
    weatherConditions: '', temperatureF: null as number | null,
    populationEstimate: 'moderate', sawQueen: false, eggsPresent: false,
    youngLarvae: false, cappedBrood: false, broodPattern: 'good',
    queenCells: [] as string[], honeyFramesCapped: 0, honeyFramesUncapped: 0,
    pollenStores: 'adequate', temper: 'calm', varroaMiteCount: null as number | null,
    diseases: [] as string[], feedingGiven: false, feedingType: 'none', feedingAmount: '',
    addedBoxes: 0, removedBoxes: 0, actionsTaken: '', nextInspectionDate: '', notes: '',
  };

  let newHoney = {
    hiveId: 0, harvestDate: new Date().toISOString().slice(0, 10),
    framesExtracted: 0, grossWeightLb: 0, waxWeightLb: 0, netWeightLb: 0,
    floralSource: '', color: 'light_amber', processingMethod: 'extractor',
    numJars: 0, jarSize: 'pint', storageLocation: '', notes: '',
  };

  let newTreatment = {
    hiveId: 0, treatmentDate: new Date().toISOString().slice(0, 10), endDate: '',
    treatmentType: 'oxalic_acid_vaporize', productName: '', dosage: '',
    reason: 'varroa', honeySuperPresent: false, notes: '',
  };

  onMount(load);

  async function load() {
    [hives, inspections, honeyHarvests, treatments, queenEvents] = await Promise.all([
      api.beekeeping.hives.list(),
      api.beekeeping.inspections.list(),
      api.beekeeping.honey.list(),
      api.beekeeping.treatments.list(),
      api.beekeeping.queens.list(),
    ]);
    if (!selectedHiveId && hives.length > 0) selectedHiveId = hives[0].id;
  }

  async function createHive() {
    if (!newHive.name) return;
    const h = await api.beekeeping.hives.create(newHive);
    hives = [...hives, h];
    showHiveForm = false;
    selectedHiveId = h.id;
    newHive = { name: '', locationDescription: '', hiveType: 'langstroth', acquisitionSource: '', numBoxes: 1, notes: '' };
    toast(`Hive "${h.name}" created`, 'success');
  }

  async function updateHive() {
    if (!editHive) return;
    const updated = await api.beekeeping.hives.update(editHive.id, editHive);
    hives = hives.map(h => h.id === editHive!.id ? updated : h);
    editHive = null;
    toast('Hive updated', 'success');
  }

  async function deleteHive(hive: Hive) {
    if (!confirm(`Delete hive "${hive.name}" and all its inspection/harvest records?`)) return;
    await api.beekeeping.hives.delete(hive.id);
    hives = hives.filter(h => h.id !== hive.id);
    if (selectedHiveId === hive.id) selectedHiveId = hives[0]?.id ?? null;
    toast('Hive deleted', 'success');
  }

  async function logInspection() {
    if (!newInspection.hiveId) return;
    const ins = await api.beekeeping.inspections.create({
      ...newInspection,
      queenCellsJson: JSON.stringify(newInspection.queenCells),
      diseasesJson: JSON.stringify(newInspection.diseases),
    } as any);
    inspections = [ins, ...inspections];
    showInspectionForm = false;
    toast('Inspection logged', 'success');
  }

  async function logHoney() {
    if (!newHoney.hiveId) return;
    // Auto-compute net weight
    const net = newHoney.grossWeightLb - newHoney.waxWeightLb;
    const h = await api.beekeeping.honey.create({ ...newHoney, netWeightLb: net < 0 ? 0 : net });
    honeyHarvests = [h, ...honeyHarvests];
    showHoneyForm = false;
    toast(`Honey harvest logged: ${(net > 0 ? net : 0).toFixed(1)} lb net`, 'success');
  }

  async function logTreatment() {
    if (!newTreatment.hiveId) return;
    const t = await api.beekeeping.treatments.create(newTreatment);
    treatments = [t, ...treatments];
    showTreatmentForm = false;
    toast('Treatment recorded', 'success');
  }

  async function deleteInspection(id: number) {
    await api.beekeeping.inspections.delete(id);
    inspections = inspections.filter(i => i.id !== id);
  }

  async function deleteHoney(id: number) {
    await api.beekeeping.honey.delete(id);
    honeyHarvests = honeyHarvests.filter(h => h.id !== id);
  }

  async function deleteTreatment(id: number) {
    await api.beekeeping.treatments.delete(id);
    treatments = treatments.filter(t => t.id !== id);
  }

  $: filteredInspections = selectedHiveId ? inspections.filter(i => i.hiveId === selectedHiveId) : inspections;
  $: filteredHoney = selectedHiveId ? honeyHarvests.filter(h => h.hiveId === selectedHiveId) : honeyHarvests;
  $: filteredTreatments = selectedHiveId ? treatments.filter(t => t.hiveId === selectedHiveId) : treatments;
  $: totalHoneyLb = filteredHoney.reduce((s, h) => s + h.netWeightLb, 0);
</script>

<div class="page-header">
  <h1>🍯 Beekeeping</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-secondary" on:click={() => { showTreatmentForm = !showTreatmentForm; activeTab = 'treatments'; }}>+ Treatment</button>
    <button class="btn btn-secondary" on:click={() => { showHoneyForm = !showHoneyForm; activeTab = 'honey'; }}>+ Honey Harvest</button>
    <button class="btn btn-secondary" on:click={() => { showInspectionForm = !showInspectionForm; activeTab = 'inspections'; }}>+ Inspection</button>
    <button class="btn btn-primary" on:click={() => { showHiveForm = !showHiveForm; activeTab = 'hives'; }}>+ Hive</button>
  </div>
</div>

<!-- Stats strip -->
{#if hives.length > 0}
<div style="display:flex;gap:12px;padding:0 20px 12px;flex-wrap:wrap">
  <div class="stat-card"><div class="stat-val">{hives.filter(h=>h.status==='active').length}</div><div class="stat-label">Active Hives</div></div>
  <div class="stat-card"><div class="stat-val">{filteredInspections.length}</div><div class="stat-label">Inspections</div></div>
  <div class="stat-card"><div class="stat-val">{totalHoneyLb.toFixed(1)} lb</div><div class="stat-label">Total Honey Harvested</div></div>
  <div class="stat-card"><div class="stat-val">{filteredHoney.reduce((s,h)=>s+h.numJars,0)}</div><div class="stat-label">Jars Filled</div></div>
</div>
{/if}

<!-- Hive selector -->
{#if hives.length > 0}
<div style="display:flex;gap:6px;padding:0 20px 12px;flex-wrap:wrap">
  <button class="hive-tab" class:active={selectedHiveId === null} on:click={() => selectedHiveId = null}>All Hives</button>
  {#each hives as h}
    <button class="hive-tab" class:active={selectedHiveId === h.id}
      on:click={() => selectedHiveId = h.id}
      style="border-left: 3px solid {STATUS_COLORS[h.status] ?? '#ccc'}">
      {HIVE_TYPE_ICONS[h.hiveType] ?? '📦'} {h.name}
    </button>
  {/each}
</div>
{/if}

<!-- Tab nav -->
<div style="display:flex;padding:0 20px 12px;border-bottom:1px solid var(--border)">
  {#each tabs as [t, l]}
    <button class="tab-btn" class:active={activeTab === t} on:click={() => activeTab = t}>{l}</button>
  {/each}
</div>

<!-- Add Hive Form -->
{#if showHiveForm && activeTab === 'hives'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">New Hive</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
    <div><span class="label">Hive name *</span><input bind:value={newHive.name} placeholder="Hive 1, Back Yard Queen…" style="width:100%"/></div>
    <div>
      <span class="label">Type</span>
      <select bind:value={newHive.hiveType} style="width:100%">
        {#each Object.entries(HIVE_TYPE_ICONS) as [v, icon]}
          <option value={v}>{icon} {v.replace('_',' ')}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">No. of Boxes</span><input type="number" bind:value={newHive.numBoxes} min="1" style="width:100%"/></div>
    <div style="grid-column:1/3"><span class="label">Location</span><input bind:value={newHive.locationDescription} placeholder="Orchard edge, South yard…" style="width:100%"/></div>
    <div><span class="label">Acquired via</span><input bind:value={newHive.acquisitionSource} placeholder="package, nuc, swarm…" style="width:100%"/></div>
  </div>
  <div style="margin-top:8px"><span class="label">Notes</span><textarea bind:value={newHive.notes} rows="2" style="width:100%;resize:vertical"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showHiveForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createHive} disabled={!newHive.name}>Create Hive</button>
  </div>
</div>
{/if}

<!-- Add Inspection Form -->
{#if showInspectionForm && activeTab === 'inspections'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Inspection</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;align-items:end">
    <div>
      <span class="label">Hive *</span>
      <select bind:value={newInspection.hiveId} style="width:100%">
        <option value={0} disabled>Select hive…</option>
        {#each hives as h}<option value={h.id}>{h.name}</option>{/each}
      </select>
    </div>
    <div><span class="label">Date</span><input type="date" bind:value={newInspection.inspectionDate} style="width:100%"/></div>
    <div><span class="label">Temperature (°F)</span><input type="number" bind:value={newInspection.temperatureF} style="width:100%"/></div>
    <div><span class="label">Weather</span><input bind:value={newInspection.weatherConditions} placeholder="Sunny, calm…" style="width:100%"/></div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:10px">
    <label class="check-label"><input type="checkbox" bind:checked={newInspection.sawQueen}> Saw Queen</label>
    <label class="check-label"><input type="checkbox" bind:checked={newInspection.eggsPresent}> Eggs</label>
    <label class="check-label"><input type="checkbox" bind:checked={newInspection.youngLarvae}> Young Larvae</label>
    <label class="check-label"><input type="checkbox" bind:checked={newInspection.cappedBrood}> Capped Brood</label>
    <label class="check-label"><input type="checkbox" bind:checked={newInspection.feedingGiven}> Fed Colony</label>
    <div>
      <span class="label">Temper</span>
      <select bind:value={newInspection.temper} style="width:100%">
        {#each ['gentle','calm','defensive','aggressive'] as t}<option value={t}>{t}</option>{/each}
      </select>
    </div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;margin-top:8px">
    <div>
      <span class="label">Population</span>
      <select bind:value={newInspection.populationEstimate} style="width:100%">
        {#each ['light','moderate','strong','overcrowded'] as p}<option value={p}>{p}</option>{/each}
      </select>
    </div>
    <div>
      <span class="label">Brood Pattern</span>
      <select bind:value={newInspection.broodPattern} style="width:100%">
        {#each ['poor','fair','good','excellent'] as p}<option value={p}>{p}</option>{/each}
      </select>
    </div>
    <div><span class="label">Capped Honey Frames</span><input type="number" bind:value={newInspection.honeyFramesCapped} min="0" style="width:100%"/></div>
    <div><span class="label">Varroa Count (per 300)</span><input type="number" bind:value={newInspection.varroaMiteCount} min="0" style="width:100%"/></div>
  </div>
  <div style="margin-top:8px"><span class="label">Actions Taken</span><textarea bind:value={newInspection.actionsTaken} rows="2" style="width:100%;resize:vertical" placeholder="Added super, removed queen cells, applied treatment…"></textarea></div>
  <div style="margin-top:6px"><span class="label">Next Inspection Date</span><input type="date" bind:value={newInspection.nextInspectionDate} style="width:180px"/></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showInspectionForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={logInspection} disabled={!newInspection.hiveId}>Save Inspection</button>
  </div>
</div>
{/if}

<!-- Add Honey Harvest Form -->
{#if showHoneyForm && activeTab === 'honey'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Honey Harvest</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px;align-items:end">
    <div>
      <span class="label">Hive *</span>
      <select bind:value={newHoney.hiveId} style="width:100%">
        <option value={0} disabled>Select hive…</option>
        {#each hives as h}<option value={h.id}>{h.name}</option>{/each}
      </select>
    </div>
    <div><span class="label">Date</span><input type="date" bind:value={newHoney.harvestDate} style="width:100%"/></div>
    <div><span class="label">Frames Extracted</span><input type="number" bind:value={newHoney.framesExtracted} min="0" style="width:100%"/></div>
    <div>
      <span class="label">Method</span>
      <select bind:value={newHoney.processingMethod} style="width:100%">
        <option value="extractor">Extractor</option>
        <option value="crush_strain">Crush & Strain</option>
        <option value="cut_comb">Cut Comb</option>
      </select>
    </div>
    <div><span class="label">Gross Weight (lb)</span><input type="number" bind:value={newHoney.grossWeightLb} min="0" step="0.1" style="width:100%"/></div>
    <div><span class="label">Wax Weight (lb)</span><input type="number" bind:value={newHoney.waxWeightLb} min="0" step="0.1" style="width:100%"/></div>
    <div>
      <span class="label">Net Honey (lb) — computed</span>
      <input value="{Math.max(0, newHoney.grossWeightLb - newHoney.waxWeightLb).toFixed(1)}" disabled style="width:100%;background:var(--surface-alt,#f5f5f5)"/>
    </div>
    <div>
      <span class="label">Color</span>
      <select bind:value={newHoney.color} style="width:100%">
        {#each ['water_white','extra_white','white','extra_light_amber','light_amber','amber','dark_amber'] as c}
          <option value={c}>{c.replace(/_/g,' ')}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">No. of Jars Filled</span><input type="number" bind:value={newHoney.numJars} min="0" style="width:100%"/></div>
    <div>
      <span class="label">Jar Size</span>
      <select bind:value={newHoney.jarSize} style="width:100%">
        {#each ['half_pint','pint','quart','half_gallon'] as s}<option value={s}>{s}</option>{/each}
      </select>
    </div>
    <div><span class="label">Floral Source</span><input bind:value={newHoney.floralSource} placeholder="Clover, wildflower…" style="width:100%"/></div>
    <div><span class="label">Storage Location</span><input bind:value={newHoney.storageLocation} placeholder="Pantry shelf 2…" style="width:100%"/></div>
  </div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showHoneyForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={logHoney} disabled={!newHoney.hiveId}>Log Harvest</button>
  </div>
</div>
{/if}

<!-- Add Treatment Form -->
{#if showTreatmentForm && activeTab === 'treatments'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Treatment</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div>
      <span class="label">Hive *</span>
      <select bind:value={newTreatment.hiveId} style="width:100%">
        <option value={0} disabled>Select hive…</option>
        {#each hives as h}<option value={h.id}>{h.name}</option>{/each}
      </select>
    </div>
    <div><span class="label">Treatment Date</span><input type="date" bind:value={newTreatment.treatmentDate} style="width:100%"/></div>
    <div><span class="label">End Date (multi-day)</span><input type="date" bind:value={newTreatment.endDate} style="width:100%"/></div>
    <div>
      <span class="label">Reason</span>
      <select bind:value={newTreatment.reason} style="width:100%">
        {#each ['varroa','nosema','preventive','other'] as r}<option value={r}>{r}</option>{/each}
      </select>
    </div>
    <div>
      <span class="label">Treatment Type</span>
      <select bind:value={newTreatment.treatmentType} style="width:100%">
        {#each ['oxalic_acid_vaporize','oxalic_drizzle','apiguard','apivar','formic','mite_away','other'] as t}
          <option value={t}>{t.replace(/_/g,' ')}</option>
        {/each}
      </select>
    </div>
    <div><span class="label">Product Name</span><input bind:value={newTreatment.productName} placeholder="Oxalic acid…" style="width:100%"/></div>
    <div><span class="label">Dosage</span><input bind:value={newTreatment.dosage} placeholder="2g per hive…" style="width:100%"/></div>
    <label class="check-label" style="align-self:flex-end;margin-bottom:8px">
      <input type="checkbox" bind:checked={newTreatment.honeySuperPresent}> Honey super present ⚠️
    </label>
  </div>
  <div style="margin-top:8px"><span class="label">Notes</span><textarea bind:value={newTreatment.notes} rows="2" style="width:100%;resize:vertical"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showTreatmentForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={logTreatment} disabled={!newTreatment.hiveId}>Save Treatment</button>
  </div>
</div>
{/if}

<!-- ── Hives Tab ───────────────────────────────────────────────────────────── -->
{#if activeTab === 'hives'}
<div style="padding:12px 20px">
  {#if hives.length === 0}
    <div class="empty-state">
      <div style="font-size:3rem">🍯</div>
      <p>No hives registered yet. Add your first hive to start tracking inspections and harvests.</p>
      <button class="btn btn-primary" on:click={() => showHiveForm = true}>+ Add Hive</button>
    </div>
  {:else}
    <div class="card-grid">
      {#each hives.filter(h => !selectedHiveId || h.id === selectedHiveId) as hive}
        {#if editHive?.id === hive.id}
          <div class="card">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <div><span class="label">Name</span><input bind:value={editHive.name} style="width:100%"/></div>
              <div><span class="label">Boxes</span><input type="number" bind:value={editHive.numBoxes} min="1" style="width:100%"/></div>
              <div>
                <span class="label">Status</span>
                <select bind:value={editHive.status} style="width:100%">
                  {#each Object.keys(STATUS_COLORS) as s}<option value={s}>{s}</option>{/each}
                </select>
              </div>
              <div><span class="label">Location</span><input bind:value={editHive.locationDescription} style="width:100%"/></div>
            </div>
            <div style="display:flex;gap:6px;margin-top:8px;justify-content:flex-end">
              <button class="btn btn-secondary btn-sm" on:click={() => editHive = null}>Cancel</button>
              <button class="btn btn-primary btn-sm" on:click={updateHive}>Save</button>
            </div>
          </div>
        {:else}
          <div class="card hive-card" style="border-top:3px solid {STATUS_COLORS[hive.status] ?? '#ccc'}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start">
              <div>
                <div style="font-size:1.8rem">{HIVE_TYPE_ICONS[hive.hiveType] ?? '📦'}</div>
                <strong>{hive.name}</strong>
                <div style="font-size:0.8rem;color:var(--text-secondary)">{hive.hiveType} · {hive.numBoxes} {hive.numBoxes === 1 ? 'box' : 'boxes'}</div>
                <span class="status-badge" style="background:{STATUS_COLORS[hive.status]}22;color:{STATUS_COLORS[hive.status]};border-color:{STATUS_COLORS[hive.status]}44">{hive.status}</span>
                {#if hive.locationDescription}<div style="font-size:0.8rem;color:var(--text-secondary);margin-top:4px">📍 {hive.locationDescription}</div>{/if}
              </div>
              <div style="display:flex;gap:4px">
                <button class="btn btn-secondary btn-sm" on:click={() => editHive = { ...hive }}>✏️</button>
                <button class="btn btn-danger btn-sm" on:click={() => deleteHive(hive)}>🗑</button>
              </div>
            </div>
            <div style="display:flex;gap:10px;margin-top:10px;padding-top:8px;border-top:1px solid var(--border);font-size:0.8rem;color:var(--text-secondary)">
              <span>🔍 {inspections.filter(i=>i.hiveId===hive.id).length} inspections</span>
              <span>🍯 {honeyHarvests.filter(h=>h.hiveId===hive.id).reduce((s,h)=>s+h.netWeightLb,0).toFixed(1)} lb honey</span>
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Inspections Tab ─────────────────────────────────────────────────────── -->
{#if activeTab === 'inspections'}
<div style="padding:12px 20px">
  {#if filteredInspections.length === 0}
    <div class="empty-state"><p>No inspections logged.</p></div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:8px">
      {#each filteredInspections as ins}
        <div class="card">
          <div style="display:flex;justify-content:space-between">
            <div>
              <strong>{ins.inspectionDate}</strong> · {hives.find(h=>h.id===ins.hiveId)?.name ?? '—'}
              <span style="margin-left:8px;font-size:0.85rem;color:var(--text-secondary)">{ins.populationEstimate} population · {ins.temper} temper</span>
            </div>
            <button class="btn btn-danger btn-sm" on:click={() => deleteInspection(ins.id)}>🗑</button>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px;font-size:0.85rem">
            <span class:check-yes={ins.sawQueen} class:check-no={!ins.sawQueen}>👑 Queen {ins.sawQueen ? '✓' : '✗'}</span>
            <span class:check-yes={ins.eggsPresent} class:check-no={!ins.eggsPresent}>🥚 Eggs {ins.eggsPresent ? '✓' : '✗'}</span>
            <span class:check-yes={ins.cappedBrood} class:check-no={!ins.cappedBrood}>🔒 Capped brood {ins.cappedBrood ? '✓' : '✗'}</span>
            <span>🍯 {ins.honeyFramesCapped} capped frames</span>
            {#if ins.varroaMiteCount !== null}<span style="color:{ins.varroaMiteCount > 2 ? 'var(--danger,#c0392b)' : 'inherit'}">🕷 {ins.varroaMiteCount} mites/300</span>{/if}
            {#if ins.nextInspectionDate}<span style="color:var(--accent-warm)">📅 Next: {ins.nextInspectionDate}</span>{/if}
          </div>
          {#if ins.actionsTaken}<p style="margin:6px 0 0;font-size:0.85rem;color:var(--text-secondary)">{ins.actionsTaken}</p>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Honey Tab ──────────────────────────────────────────────────────────── -->
{#if activeTab === 'honey'}
<div style="padding:12px 20px">
  {#if filteredHoney.length === 0}
    <div class="empty-state"><p>No honey harvests logged.</p></div>
  {:else}
    <table class="data-table">
      <thead>
        <tr><th>Date</th><th>Hive</th><th>Frames</th><th>Net Weight</th><th>Jars</th><th>Color</th><th>Source</th><th></th></tr>
      </thead>
      <tbody>
        {#each filteredHoney as h}
          <tr>
            <td>{h.harvestDate}</td>
            <td>{hives.find(hv=>hv.id===h.hiveId)?.name ?? '—'}</td>
            <td>{h.framesExtracted}</td>
            <td><strong>{h.netWeightLb.toFixed(1)} lb</strong></td>
            <td>{h.numJars} × {h.jarSize}</td>
            <td>{h.color.replace(/_/g,' ')}</td>
            <td style="color:var(--text-secondary);font-size:0.85rem">{h.floralSource || '—'}</td>
            <td><button class="btn btn-danger btn-sm" on:click={() => deleteHoney(h.id)}>🗑</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</div>
{/if}

<!-- ── Treatments Tab ────────────────────────────────────────────────────── -->
{#if activeTab === 'treatments'}
<div style="padding:12px 20px">
  {#if filteredTreatments.length === 0}
    <div class="empty-state"><p>No treatments recorded.</p></div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:8px">
      {#each filteredTreatments as t}
        <div class="card" style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <strong>{t.treatmentDate}</strong> · {hives.find(h=>h.id===t.hiveId)?.name ?? '—'}
            <span class="badge" style="margin-left:8px">{t.reason}</span>
            {#if t.honeySuperPresent}<span class="badge" style="background:#fff3cd;border-color:#ffc107;color:#856404;margin-left:4px">⚠️ Super present</span>{/if}
            <div style="margin-top:4px;font-size:0.9rem">{t.treatmentType.replace(/_/g,' ')} {t.productName ? `— ${t.productName}` : ''} {t.dosage ? `(${t.dosage})` : ''}</div>
            {#if t.endDate}<div style="font-size:0.8rem;color:var(--text-secondary)">Ends: {t.endDate}</div>{/if}
          </div>
          <button class="btn btn-danger btn-sm" on:click={() => deleteTreatment(t.id)}>🗑</button>
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Queens Tab ────────────────────────────────────────────────────────── -->
{#if activeTab === 'queens'}
<div style="padding:12px 20px">
  {#if queenEvents.filter(q => !selectedHiveId || q.hiveId === selectedHiveId).length === 0}
    <div class="empty-state"><p>No queen events recorded. Log queen installations, swarms, and supersedures here.</p></div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:8px">
      {#each queenEvents.filter(q => !selectedHiveId || q.hiveId === selectedHiveId) as qe}
        <div class="card" style="display:flex;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="display:flex;align-items:center;gap:8px">
              {#if qe.queenYear}
                <span class="queen-dot" style="background:{queenColor(qe.queenYear)};border:1px solid #0004" title="Queen year {qe.queenYear}"></span>
              {/if}
              <strong>{qe.eventDate}</strong> · {hives.find(h=>h.id===qe.hiveId)?.name ?? '—'}
              <span class="badge">{qe.eventType.replace(/_/g,' ')}</span>
            </div>
            {#if qe.queenBreed}<div style="font-size:0.85rem;margin-top:4px">Breed: {qe.queenBreed} · Source: {qe.queenSource.replace(/_/g,' ')}</div>{/if}
            {#if qe.notes}<p style="margin:4px 0 0;font-size:0.85rem;color:var(--text-secondary)">{qe.notes}</p>{/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<style>
  .stat-card { background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 16px;text-align:center;min-width:90px; }
  .stat-val { font-size:1.5rem;font-weight:700;color:var(--accent); }
  .stat-label { font-size:0.75rem;color:var(--text-secondary);margin-top:2px; }
  .hive-tab { background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:4px 12px;font-size:0.85rem;cursor:pointer;transition:all 0.15s; }
  .hive-tab:hover { background:var(--surface-hover); }
  .hive-tab.active { background:var(--accent);color:white;border-color:var(--accent); }
  .tab-btn { background:none;border:none;border-bottom:2px solid transparent;padding:8px 16px;font-size:0.9rem;cursor:pointer;color:var(--text-secondary); }
  .tab-btn.active { color:var(--accent);border-color:var(--accent); }
  .check-label { display:flex;align-items:center;gap:6px;font-size:0.85rem;cursor:pointer; }
  .check-yes { color:var(--success, #27ae60); }
  .check-no { color:var(--text-secondary); }
  .card-grid { display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px; }
  .hive-card { transition:box-shadow 0.15s; }
  .status-badge { display:inline-block;border-radius:10px;border:1px solid;padding:1px 8px;font-size:0.75rem;margin-top:4px; }
  .badge { background:var(--surface-alt,var(--surface));border:1px solid var(--border);border-radius:10px;padding:1px 7px;font-size:0.75rem;color:var(--text-secondary); }
  .data-table { width:100%;border-collapse:collapse;font-size:0.9rem; }
  .data-table th { text-align:left;padding:8px 12px;border-bottom:2px solid var(--border);color:var(--text-secondary);font-size:0.8rem;text-transform:uppercase;letter-spacing:0.05em; }
  .data-table td { padding:8px 12px;border-bottom:1px solid var(--border); }
  .empty-state { text-align:center;padding:60px 20px;color:var(--text-secondary); }
  .btn-sm { padding:3px 8px;font-size:0.8rem; }
  .btn-danger { background:var(--danger,#c0392b);color:white;border-color:var(--danger,#c0392b); }
  .queen-dot { display:inline-block;width:16px;height:16px;border-radius:50%;flex-shrink:0; }
</style>
