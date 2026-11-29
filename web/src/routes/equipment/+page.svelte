<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import type { Equipment, EquipmentCapability, MaintenanceRecord, MaintenanceSchedule } from '$lib/types.js';

  let equipment: Equipment[] = [];
  let records: MaintenanceRecord[] = [];
  let schedules: MaintenanceSchedule[] = [];
  let activeTab: 'equipment' | 'maintenance' = 'equipment';
  let showEquipmentForm = false;
  let showRecordForm = false;
  let showScheduleForm = false;
  let selectedEquipmentId: number | null = null;

  const CATEGORY_ICONS: Record<string, string> = {
    mower: '🟩',
    tractor: '🚜', hand_tool: '🔨', power_tool: '⚡', irrigation: '💧',
    vehicle: '🚗', livestock: '🐄', beekeeping: '🐝', storage: '🏚',
    processing: '⚙️', trailer: '🚛', other: '🔧',
  };

  const CAPABILITY_OPTIONS: Array<{ value: EquipmentCapability; label: string }> = [
    { value: 'canMow', label: 'Mow turf' },
    { value: 'canCollectClippings', label: 'Collect clippings (bagger)' },
    { value: 'canDethatch', label: 'Dethatch' },
    { value: 'canSweep', label: 'Sweep debris' },
    { value: 'canAerate', label: 'Aerate' },
    { value: 'canTow', label: 'Tow attachments' },
    { value: 'canMulch', label: 'Mulch' },
    { value: 'canStripe', label: 'Stripe lawn' },
  ];

  const CONDITION_COLORS: Record<string, string> = {
    excellent: '#27ae60', good: '#2ecc71', fair: '#f39c12', poor: '#e74c3c', out_of_service: '#7f8c8d',
  };

  let newEquipment = {
    name: '', category: 'other', make: '', model: '', year: null as number | null,
    serialNumber: '', purchaseDate: '', purchaseCost: null as number | null,
    equipmentType: 'tool', mowerType: 'other', attachmentType: 'other',
    cutWidthInches: null as number | null, hopperCapacityCuFt: null as number | null,
    maxTowWeightLbs: null as number | null, speedMph: null as number | null,
    capabilities: [] as EquipmentCapability[],
    hoursUsed: 0, condition: 'good', storageLocation: '', notes: '',
  };

  let newRecord = {
    equipmentId: null as number | null,
    serviceDate: new Date().toISOString().slice(0, 10),
    serviceType: 'routine', description: '', cost: null as number | null,
    performedBy: 'self', hoursAtService: null as number | null,
    partsReplaced: '', nextServiceDate: '', nextServiceHours: null as number | null,
    notes: '',
  };

  let newSchedule = {
    equipmentId: null as number | null,
    taskName: '', intervalDays: null as number | null,
    intervalHours: null as number | null,
    lastDoneDate: '', nextDueDate: '', notes: '',
  };

  onMount(load);

  async function load() {
    [equipment, records, schedules] = await Promise.all([
      api.equipment.list(),
      api.maintenance.records.list(),
      api.maintenance.schedules.list(),
    ]);
  }

  async function createEquipment() {
    if (!newEquipment.name) return;
    const eq = await api.equipment.create(newEquipment);
    equipment = [...equipment, eq];
    showEquipmentForm = false;
    newEquipment = {
      name: '', category: 'other', make: '', model: '', year: null, serialNumber: '', purchaseDate: '', purchaseCost: null,
      equipmentType: 'tool', mowerType: 'other', attachmentType: 'other',
      cutWidthInches: null, hopperCapacityCuFt: null, maxTowWeightLbs: null, speedMph: null,
      capabilities: [],
      hoursUsed: 0, condition: 'good', storageLocation: '', notes: '',
    };
    toast(`${eq.name} added`, 'success');
  }

  function toggleCapability(capability: EquipmentCapability, checked: boolean) {
    if (checked) {
      if (!newEquipment.capabilities.includes(capability)) {
        newEquipment.capabilities = [...newEquipment.capabilities, capability];
      }
      return;
    }
    newEquipment.capabilities = newEquipment.capabilities.filter((value) => value !== capability);
  }

  async function createRecord() {
    if (!newRecord.equipmentId || !newRecord.description) return;
    const rec = await api.maintenance.records.create(newRecord);
    records = [rec, ...records];
    // Refresh equipment hours
    if (newRecord.hoursAtService) equipment = await api.equipment.list();
    showRecordForm = false;
    newRecord = { ...newRecord, description: '', cost: null, hoursAtService: null, partsReplaced: '', nextServiceDate: '', nextServiceHours: null, notes: '' };
    toast('Maintenance recorded', 'success');
  }

  async function createSchedule() {
    if (!newSchedule.equipmentId || !newSchedule.taskName) return;
    const s = await api.maintenance.schedules.create(newSchedule);
    schedules = [...schedules, s];
    showScheduleForm = false;
    newSchedule = { ...newSchedule, taskName: '', intervalDays: null, intervalHours: null, lastDoneDate: '', nextDueDate: '', notes: '' };
    toast('Schedule added', 'success');
  }

  async function deleteEquipment(id: number) {
    if (!confirm('Delete this equipment and all its records?')) return;
    await api.equipment.delete(id);
    equipment = equipment.filter(e => e.id !== id);
    records = records.filter(r => r.equipmentId !== id);
    schedules = schedules.filter(s => s.equipmentId !== id);
    toast('Deleted', 'success');
  }

  async function deleteRecord(id: number) {
    await api.maintenance.records.delete(id);
    records = records.filter(r => r.id !== id);
  }

  async function deleteSchedule(id: number) {
    await api.maintenance.schedules.delete(id);
    schedules = schedules.filter(s => s.id !== id);
  }

  function isOverdue(s: MaintenanceSchedule): boolean {
    if (!s.nextDueDate) return false;
    return new Date(s.nextDueDate) < new Date();
  }

  function equipmentName(id: number): string {
    return equipment.find(e => e.id === id)?.name ?? '—';
  }

  $: filteredRecords = selectedEquipmentId
    ? records.filter(r => r.equipmentId === selectedEquipmentId)
    : records;

  $: filteredSchedules = selectedEquipmentId
    ? schedules.filter(s => s.equipmentId === selectedEquipmentId)
    : schedules;

  $: overdueCount = schedules.filter(isOverdue).length;

  $: totalValue = equipment.reduce((s, e) => s + (e.purchaseCost ?? 0), 0);
</script>

<div class="page-header">
  <h1>🔧 Equipment</h1>
  <div style="display:flex;gap:8px">
    {#if activeTab === 'equipment'}
      <button class="btn btn-primary" on:click={() => showEquipmentForm = !showEquipmentForm}>+ Add Equipment</button>
    {:else}
      <button class="btn btn-secondary" on:click={() => { showScheduleForm = !showScheduleForm; showRecordForm = false; }}>+ Schedule</button>
      <button class="btn btn-primary" on:click={() => { showRecordForm = !showRecordForm; showScheduleForm = false; }}>+ Service Record</button>
    {/if}
  </div>
</div>

<!-- Stats -->
<div style="display:flex;gap:12px;padding:0 20px 12px;flex-wrap:wrap">
  <div class="stat-card"><div class="stat-val">{equipment.length}</div><div class="stat-label">Equipment</div></div>
  <div class="stat-card"><div class="stat-val">{records.length}</div><div class="stat-label">Service Records</div></div>
  {#if overdueCount > 0}
    <div class="stat-card" style="border-color:#e74c3c">
      <div class="stat-val" style="color:#e74c3c">{overdueCount}</div>
      <div class="stat-label">Overdue Tasks</div>
    </div>
  {:else}
    <div class="stat-card" style="border-color:#27ae60">
      <div class="stat-val" style="color:#27ae60">✓</div>
      <div class="stat-label">All current</div>
    </div>
  {/if}
  {#if totalValue > 0}
    <div class="stat-card"><div class="stat-val">${totalValue.toLocaleString()}</div><div class="stat-label">Assets tracked</div></div>
  {/if}
</div>

<!-- Tabs -->
<div style="display:flex;padding:0 20px 0;border-bottom:1px solid var(--border)">
  <button class="tab-btn" class:active={activeTab === 'equipment'} on:click={() => activeTab = 'equipment'}>🏷️ Equipment Registry</button>
  <button class="tab-btn" class:active={activeTab === 'maintenance'} on:click={() => activeTab = 'maintenance'}>
    🔩 Maintenance
    {#if overdueCount > 0}<span class="overdue-badge">{overdueCount}</span>{/if}
  </button>
</div>

<!-- ── Add Equipment Form ──────────────────────────────────────────────────── -->
{#if showEquipmentForm && activeTab === 'equipment'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Add Equipment</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div style="grid-column:1/3"><span class="label">Name *</span><input bind:value={newEquipment.name} placeholder="John Deere X300, Husqvarna 450…" style="width:100%"/></div>
    <div>
      <span class="label">Category</span>
      <select bind:value={newEquipment.category} style="width:100%">
        {#each Object.entries(CATEGORY_ICONS) as [v, icon]}<option value={v}>{icon} {v.replace(/_/g,' ')}</option>{/each}
      </select>
    </div>
    <div>
      <span class="label">Condition</span>
      <select bind:value={newEquipment.condition} style="width:100%">
        {#each ['excellent','good','fair','poor','out_of_service'] as c}<option value={c}>{c}</option>{/each}
      </select>
    </div>
    <div><span class="label">Make</span><input bind:value={newEquipment.make} placeholder="John Deere, Husqvarna…" style="width:100%"/></div>
    <div><span class="label">Model</span><input bind:value={newEquipment.model} placeholder="X300, 450…" style="width:100%"/></div>
    <div>
      <span class="label">Equipment Type</span>
      <select bind:value={newEquipment.equipmentType} style="width:100%">
        {#each ['machine', 'attachment', 'implement', 'tool'] as t}<option value={t}>{t}</option>{/each}
      </select>
    </div>
    <div>
      <span class="label">Mower Type</span>
      <select bind:value={newEquipment.mowerType} style="width:100%">
        {#each ['other', 'riding', 'zero_turn', 'walk_behind', 'robotic', 'push_reel'] as t}<option value={t}>{t.replace('_', ' ')}</option>{/each}
      </select>
    </div>
    <div>
      <span class="label">Attachment Type</span>
      <select bind:value={newEquipment.attachmentType} style="width:100%">
        {#each ['other', 'deck', 'bagger', 'dethatcher', 'aerator', 'sweeper', 'spreader', 'sprayer', 'roller', 'trailer'] as t}<option value={t}>{t}</option>{/each}
      </select>
    </div>
    <div><span class="label">Year</span><input type="number" bind:value={newEquipment.year} placeholder="2018" style="width:100%"/></div>
    <div><span class="label">Serial #</span><input bind:value={newEquipment.serialNumber} style="width:100%"/></div>
    <div><span class="label">Purchase Date</span><input type="date" bind:value={newEquipment.purchaseDate} style="width:100%"/></div>
    <div><span class="label">Purchase Cost ($)</span><input type="number" bind:value={newEquipment.purchaseCost} min="0" step="0.01" style="width:100%"/></div>
    <div><span class="label">Cut Width (in)</span><input type="number" bind:value={newEquipment.cutWidthInches} min="0" step="0.1" style="width:100%"/></div>
    <div><span class="label">Hopper (cu ft)</span><input type="number" bind:value={newEquipment.hopperCapacityCuFt} min="0" step="0.1" style="width:100%"/></div>
    <div><span class="label">Max Tow Weight (lb)</span><input type="number" bind:value={newEquipment.maxTowWeightLbs} min="0" style="width:100%"/></div>
    <div><span class="label">Speed (mph)</span><input type="number" bind:value={newEquipment.speedMph} min="0" step="0.1" style="width:100%"/></div>
    <div><span class="label">Hours Used</span><input type="number" bind:value={newEquipment.hoursUsed} min="0" style="width:100%"/></div>
    <div><span class="label">Storage Location</span><input bind:value={newEquipment.storageLocation} placeholder="Barn, Shed A…" style="width:100%"/></div>
  </div>
  <div style="margin-top:8px">
    <span class="label">Capabilities</span>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">
      {#each CAPABILITY_OPTIONS as capability}
        <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;border:1px solid var(--border);border-radius:999px;padding:2px 10px;background:var(--surface)">
          <input
            type="checkbox"
            checked={newEquipment.capabilities.includes(capability.value)}
            on:change={(event) => toggleCapability(capability.value, (event.currentTarget as HTMLInputElement).checked)}
          />
          {capability.label}
        </label>
      {/each}
    </div>
  </div>
  <div style="margin-top:8px"><span class="label">Notes</span><textarea bind:value={newEquipment.notes} rows="2" style="width:100%;resize:vertical"></textarea></div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showEquipmentForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createEquipment} disabled={!newEquipment.name}>Add</button>
  </div>
</div>
{/if}

<!-- ── Service Record Form ─────────────────────────────────────────────────── -->
{#if showRecordForm && activeTab === 'maintenance'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Log Service Record</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div style="grid-column:1/3">
      <span class="label">Equipment *</span>
      <select bind:value={newRecord.equipmentId} style="width:100%">
        <option value={null}>Select equipment…</option>
        {#each equipment as eq}<option value={eq.id}>{CATEGORY_ICONS[eq.category]} {eq.name}</option>{/each}
      </select>
    </div>
    <div><span class="label">Date</span><input type="date" bind:value={newRecord.serviceDate} style="width:100%"/></div>
    <div>
      <span class="label">Service Type</span>
      <select bind:value={newRecord.serviceType} style="width:100%">
        {#each ['routine','repair','inspection','modification','cleaning','sharpening','other'] as t}<option value={t}>{t}</option>{/each}
      </select>
    </div>
    <div style="grid-column:1/3"><span class="label">Description *</span><input bind:value={newRecord.description} placeholder="Oil change, blade sharpen, belt replacement…" style="width:100%"/></div>
    <div><span class="label">Performed By</span><input bind:value={newRecord.performedBy} placeholder="self, John's Shop…" style="width:100%"/></div>
    <div><span class="label">Cost ($)</span><input type="number" bind:value={newRecord.cost} min="0" step="0.01" style="width:100%"/></div>
    <div><span class="label">Hours at Service</span><input type="number" bind:value={newRecord.hoursAtService} min="0" placeholder="Updates equipment hours" style="width:100%"/></div>
    <div><span class="label">Parts Replaced</span><input bind:value={newRecord.partsReplaced} placeholder="Spark plugs, air filter…" style="width:100%"/></div>
    <div><span class="label">Next Service Date</span><input type="date" bind:value={newRecord.nextServiceDate} style="width:100%"/></div>
  </div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showRecordForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createRecord} disabled={!newRecord.equipmentId || !newRecord.description}>Log Service</button>
  </div>
</div>
{/if}

<!-- ── Schedule Form ───────────────────────────────────────────────────────── -->
{#if showScheduleForm && activeTab === 'maintenance'}
<div class="card" style="margin:12px 20px">
  <h3 style="margin:0 0 12px">Add Maintenance Schedule</h3>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:8px">
    <div>
      <span class="label">Equipment *</span>
      <select bind:value={newSchedule.equipmentId} style="width:100%">
        <option value={null}>Select…</option>
        {#each equipment as eq}<option value={eq.id}>{eq.name}</option>{/each}
      </select>
    </div>
    <div style="grid-column:2/4"><span class="label">Task Name *</span><input bind:value={newSchedule.taskName} placeholder="Oil change, blade sharpen, annual inspection…" style="width:100%"/></div>
    <div><span class="label">Every N days</span><input type="number" bind:value={newSchedule.intervalDays} min="1" placeholder="365" style="width:100%"/></div>
    <div><span class="label">Every N hours</span><input type="number" bind:value={newSchedule.intervalHours} min="1" placeholder="50" style="width:100%"/></div>
    <div><span class="label">Last Done</span><input type="date" bind:value={newSchedule.lastDoneDate} style="width:100%"/></div>
    <div><span class="label">Next Due</span><input type="date" bind:value={newSchedule.nextDueDate} style="width:100%"/></div>
  </div>
  <div style="display:flex;gap:8px;margin-top:10px;justify-content:flex-end">
    <button class="btn btn-secondary" on:click={() => showScheduleForm = false}>Cancel</button>
    <button class="btn btn-primary" on:click={createSchedule} disabled={!newSchedule.equipmentId || !newSchedule.taskName}>Add Schedule</button>
  </div>
</div>
{/if}

<!-- ── Equipment Registry Tab ─────────────────────────────────────────────── -->
{#if activeTab === 'equipment'}
<div style="padding:12px 20px">
  {#if equipment.length === 0}
    <div class="empty-state">
      <div style="font-size:3rem">🔧</div>
      <p>No equipment tracked yet. Add tractors, tools, vehicles, and implements.</p>
      <button class="btn btn-primary" on:click={() => showEquipmentForm = true}>+ Add First Equipment</button>
    </div>
  {:else}
    <div class="eq-grid">
      {#each equipment as eq}
        {@const eqRecords = records.filter(r => r.equipmentId === eq.id)}
        {@const lastService = eqRecords.sort((a,b) => b.serviceDate.localeCompare(a.serviceDate))[0]}
        <div class="eq-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div style="display:flex;gap:8px;align-items:center">
              <span style="font-size:2rem">{CATEGORY_ICONS[eq.category] ?? '🔧'}</span>
              <div>
                <strong>{eq.name}</strong>
                {#if eq.make || eq.model}<div style="font-size:0.8rem;color:var(--text-secondary)">{eq.make} {eq.model}{eq.year ? ` (${eq.year})` : ''}</div>{/if}
              </div>
            </div>
            <button class="btn btn-danger btn-sm" on:click={() => deleteEquipment(eq.id)}>🗑</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <span class="badge" style="border-color:{CONDITION_COLORS[eq.condition] ?? '#ccc'};color:{CONDITION_COLORS[eq.condition] ?? '#ccc'}">{eq.condition}</span>
            {#if eq.equipmentType}<span class="badge">{eq.equipmentType}</span>{/if}
            {#if eq.mowerType && eq.mowerType !== 'other'}<span class="badge">{eq.mowerType.replace('_', ' ')}</span>{/if}
            {#if eq.attachmentType && eq.attachmentType !== 'other'}<span class="badge">{eq.attachmentType}</span>{/if}
            {#if eq.cutWidthInches}<span class="badge">{eq.cutWidthInches}" deck</span>{/if}
            {#if (eq.hoursUsed ?? 0) > 0}<span class="badge">{eq.hoursUsed} hrs</span>{/if}
            {#if eq.storageLocation}<span class="badge">📍 {eq.storageLocation}</span>{/if}
            {#if eq.sourceSystem === 'homebox'}<span class="badge">Homebox sync</span>{/if}
          </div>
          {#if eq.capabilities && eq.capabilities.length > 0}
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
              {#each eq.capabilities as capability}
                <span class="badge">{capability}</span>
              {/each}
            </div>
          {/if}
          {#if lastService}
            <div style="margin-top:8px;font-size:0.8rem;color:var(--text-secondary)">
              Last service: {lastService.serviceDate} — {lastService.description}
            </div>
          {/if}
          {#if eq.purchaseCost}<div style="font-size:0.8rem;color:var(--text-secondary);margin-top:2px">Value: ${eq.purchaseCost.toLocaleString()}</div>{/if}
          {#if eq.notes}<p style="margin:6px 0 0;font-size:0.8rem">{eq.notes}</p>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
{/if}

<!-- ── Maintenance Tab ────────────────────────────────────────────────────── -->
{#if activeTab === 'maintenance'}
<div style="padding:12px 20px">
  {#if equipment.length > 0}
    <div style="display:flex;gap:8px;margin-bottom:12px;align-items:center;flex-wrap:wrap">
      <span class="label" style="margin:0">Filter:</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="filter-btn" class:active={selectedEquipmentId === null} on:click={() => selectedEquipmentId = null}>All</button>
        {#each equipment as eq}
          <button class="filter-btn" class:active={selectedEquipmentId === eq.id} on:click={() => selectedEquipmentId = eq.id}>
            {CATEGORY_ICONS[eq.category]} {eq.name}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Schedules -->
  {#if filteredSchedules.length > 0}
    <h3 style="margin:0 0 8px;font-size:0.9rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-secondary)">Recurring Tasks</h3>
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:16px">
      {#each filteredSchedules.sort((a,b) => isOverdue(a) ? -1 : 1) as s}
        <div class="schedule-row" class:overdue={isOverdue(s)}>
          <div>
            <strong>{s.taskName}</strong>
            <span style="color:var(--text-secondary);font-size:0.85rem;margin-left:8px">— {equipmentName(s.equipmentId ?? 0)}</span>
            <div style="font-size:0.8rem;color:var(--text-secondary);margin-top:2px">
              {#if s.intervalDays}Every {s.intervalDays} days · {/if}
              {#if s.intervalHours}Every {s.intervalHours} hrs · {/if}
              {#if s.nextDueDate}<span class:overdue-text={isOverdue(s)}>Due {s.nextDueDate}</span>{/if}
            </div>
          </div>
          <button class="btn btn-danger btn-sm" on:click={() => deleteSchedule(s.id)}>🗑</button>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Records -->
  <h3 style="margin:0 0 8px;font-size:0.9rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-secondary)">Service History</h3>
  {#if filteredRecords.length === 0}
    <div class="empty-state" style="padding:40px 20px">
      <p>No service records yet. Log your first maintenance or repair.</p>
    </div>
  {:else}
    <div style="display:flex;flex-direction:column;gap:6px">
      {#each filteredRecords as r}
        <div class="record-row">
          <div style="flex:1">
            <div style="display:flex;gap:8px;align-items:center">
              <strong style="font-size:0.9rem">{r.description}</strong>
              <span class="badge">{r.serviceType}</span>
              {#if r.cost}<span class="badge">${r.cost}</span>{/if}
            </div>
            <div style="font-size:0.8rem;color:var(--text-secondary);margin-top:2px">
              {r.serviceDate} · {equipmentName(r.equipmentId ?? 0)} · {r.performedBy}
              {#if r.hoursAtService} · {r.hoursAtService} hrs{/if}
            </div>
            {#if r.partsReplaced}<div style="font-size:0.8rem;margin-top:2px">Parts: {r.partsReplaced}</div>{/if}
          </div>
          <button class="btn btn-danger btn-sm" on:click={() => deleteRecord(r.id)}>🗑</button>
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
  .tab-btn { background:none;border:none;border-bottom:2px solid transparent;padding:8px 16px;font-size:0.9rem;cursor:pointer;color:var(--text-secondary);display:flex;align-items:center;gap:4px; }
  .tab-btn.active { color:var(--accent);border-color:var(--accent); }
  .overdue-badge { background:#e74c3c;color:white;border-radius:999px;font-size:0.7rem;padding:1px 6px;font-weight:700; }
  .eq-grid { display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px; }
  .eq-card { background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px; }
  .badge { display:inline-block;border:1px solid var(--border);border-radius:4px;font-size:0.75rem;padding:1px 6px;color:var(--text-secondary); }
  .schedule-row { display:flex;justify-content:space-between;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 12px; }
  .schedule-row.overdue { border-color:#e74c3c;background:rgba(231,76,60,0.05); }
  .overdue-text { color:#e74c3c;font-weight:700; }
  .record-row { display:flex;justify-content:space-between;align-items:flex-start;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 12px; }
  .filter-btn { background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:3px 10px;font-size:0.8rem;cursor:pointer; }
  .filter-btn.active { background:var(--accent);color:white;border-color:var(--accent); }
  .empty-state { text-align:center;padding:60px 20px;color:var(--text-secondary); }
  .btn-sm { padding:3px 8px;font-size:0.8rem; }
  .btn-danger { background:var(--danger,#c0392b);color:white;border-color:var(--danger,#c0392b); }
</style>
