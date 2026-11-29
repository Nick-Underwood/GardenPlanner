<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import type { IrrigationZone } from '$lib/types.js';

  let zones: IrrigationZone[] = [];
  let showAddForm = false;
  let editZone: IrrigationZone | null = null;
  let watering: Record<number, 'starting' | 'stopping' | undefined> = {};

  type SyncStatus = {
    wateringDriver: string;
    controllers: Record<string, { status: string | null; currentZone: unknown; nextZone: unknown; zoneCount: number | null; sequences: Array<{ name: string; enabled: boolean; status: string; suspended: string | null; start: string | null }> } | null>;
    rain: {
      dailyRainIn: number | null;
      rain24hIn: number | null;
      rainfallIntensity: string | null;
      ws90CreditedRainIn: number | null;
      skipThresholdIn: number | null;
      lastUpdated: string | null;
    } | null;
    zones: Array<{ id: number; name: string; haEntityId: string | null; haControllerId: string | null; haZoneId: string | null; iuEntityId: string | null; controllable: boolean; siBucketEntityId: string | null; lastWateredAt: string | null; nextScheduledAt: string | null; wateringStatus: string | null; lastDurationSeconds: number | null; isLinked: boolean; wateringDecision: 'approved' | 'skip_rain' | 'watch_bucket' | 'manual' }>;
  };
  let syncStatus: SyncStatus | null = null;

  const newZone = {
    name: '',
    method: 'drip' as IrrigationZone['method'],
    frequencyDays: 3,
    durationMinutes: 30,
    scheduleDays: [] as string[],
    isActive: true,
    gallonsPerRun: '',
    notes: '',
  };

  function resetNewZone() {
    newZone.name = '';
    newZone.method = 'drip';
    newZone.frequencyDays = 3;
    newZone.durationMinutes = 30;
    newZone.scheduleDays = [];
    newZone.isActive = true;
    newZone.gallonsPerRun = '';
    newZone.notes = '';
  }

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const METHOD_ICONS: Record<string, string> = { drip: '◌', sprinkler: '≋', soaker: '〰', hand: '◎' };

  $: gardenId = $settingsStore.activeGardenId;

  onMount(async () => { if (gardenId) await load(); });
  $: if (gardenId) load();

  async function load() {
    if (!gardenId) return;
    [zones, syncStatus] = await Promise.all([
      api.gardens.irrigation.list(gardenId),
      api.irrigation.syncStatus(gardenId).catch(() => null),
    ]);
  }

  function syncMeta(zoneId: number) {
    return syncStatus?.zones.find(z => z.id === zoneId);
  }

  async function startWatering(zone: IrrigationZone) {
    watering[zone.id] = 'starting'; watering = watering;
    try {
      const r = await api.irrigation.wateringStart(zone.id);
      toast(`Started ${zone.name} (${r.wateringStatus})`, 'success');
      await load();
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    } finally {
      watering[zone.id] = undefined; watering = watering;
    }
  }

  async function stopWatering(zone: IrrigationZone) {
    watering[zone.id] = 'stopping'; watering = watering;
    try {
      const r = await api.irrigation.wateringStop(zone.id);
      toast(`Stopped ${zone.name} (${r.wateringStatus})`, 'success');
      await load();
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    } finally {
      watering[zone.id] = undefined; watering = watering;
    }
  }

  async function createZone() {
    if (!gardenId || !newZone.name) return;
    const z = await api.gardens.irrigation.create(gardenId, {
      ...newZone,
      gallonsPerRun: newZone.gallonsPerRun ? parseFloat(newZone.gallonsPerRun) : null,
    });
    zones = [...zones, z];
    showAddForm = false;
    resetNewZone();
    toast('Zone created', 'success');
  }

  async function toggleActive(zone: IrrigationZone) {
    const updated = await api.irrigation.update(zone.id, { isActive: !zone.isActive });
    zones = zones.map(z => z.id === zone.id ? updated : z);
  }

  async function deleteZone(zone: IrrigationZone) {
    if (!confirm(`Delete zone "${zone.name}"? Cells assigned to this zone will be unlinked.`)) return;
    await api.irrigation.delete(zone.id);
    zones = zones.filter(z => z.id !== zone.id);
    toast('Zone deleted', 'success');
  }

  async function bindHa(zone: IrrigationZone, value: string) {
    try {
      const updated = await api.irrigation.syncToHa(zone.id, { ha_entity_id: value.trim() || null });
      zones = zones.map(z => z.id === zone.id ? updated : z);
      toast(value.trim() ? `Linked "${zone.name}" to ${value.trim()}` : `Unlinked "${zone.name}"`, 'success');
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    }
  }

  function toggleDay(day: string) {
    if (newZone.scheduleDays.includes(day)) {
      newZone.scheduleDays = newZone.scheduleDays.filter(d => d !== day);
    } else {
      newZone.scheduleDays = [...newZone.scheduleDays, day];
    }
  }

  const methodColors: Record<string, string> = {
    drip: '#5f97b2', sprinkler: '#4a9e8c', soaker: '#7a9e50', hand: '#b87340'
  };
</script>

<div class="page-header">
  <h1>Irrigation Manager</h1>
  <button class="btn btn-primary" on:click={() => showAddForm = !showAddForm}>+ Zone</button>
</div>

{#if showAddForm}
  <div class="card" style="margin: 0 20px 12px">
    <div style="display:grid;grid-template-columns:1fr 140px 120px 120px;gap:8px;align-items:end">
      <div><span class="label">Zone name *</span><input bind:value={newZone.name} placeholder="Front drip, Back soaker…" style="width:100%"/></div>
      <div><span class="label">Method</span>
        <select bind:value={newZone.method} style="width:100%">
          <option value="drip">◌ Drip</option>
          <option value="sprinkler">≋ Sprinkler</option>
          <option value="soaker">〰 Soaker hose</option>
          <option value="hand">◎ Hand water</option>
        </select>
      </div>
      <div><span class="label">Duration (min)</span><input type="number" bind:value={newZone.durationMinutes} min="5" max="120" style="width:100%"/></div>
      <div><span class="label">Frequency (days)</span><input type="number" bind:value={newZone.frequencyDays} min="1" max="30" style="width:100%"/></div>
    </div>

    <div style="margin-top:8px">
      <span class="label">Schedule days</span>
      <div style="display:flex;gap:4px;margin-top:4px">
        {#each DAYS as day}
          <button class="day-chip" class:is-active={newZone.scheduleDays.includes(day)}
            on:click={() => toggleDay(day)}>{day}</button>
        {/each}
      </div>
    </div>

    <div style="margin-top:8px;display:grid;grid-template-columns:160px 1fr;gap:8px;align-items:end">
      <div><span class="label">Gallons/run (optional)</span><input type="number" step="0.1" bind:value={newZone.gallonsPerRun} style="width:100%"/></div>
      <div><span class="label">Notes (emitters, pressure, filter size…)</span><input bind:value={newZone.notes} style="width:100%"/></div>
    </div>

    <div style="display:flex;gap:8px;margin-top:10px">
      <button class="btn btn-primary" on:click={createZone} disabled={!newZone.name}>Create zone</button>
      <button class="btn btn-ghost" on:click={() => showAddForm = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body">
  {#if zones.length === 0}
    <div class="empty-state card">
      <h3>No irrigation zones yet</h3>
      <p>Create zones here, then assign cells to zones using the Irrigation tool on the Garden Map.</p>
    </div>
  {:else}
    <div class="zones-grid">
      {#each zones as zone (zone.id)}
        <div class="zone-card card" class:is-inactive={!zone.isActive}>
          <div class="zone-header">
            <span class="zone-method-icon" style="background:{methodColors[zone.method]}22;color:{methodColors[zone.method]}">
              {METHOD_ICONS[zone.method]}
            </span>
            <div class="zone-info">
              <strong class="zone-name">{zone.name}</strong>
              <span class="zone-method">{zone.method}</span>
            </div>
            <div class="zone-active-toggle">
              <button
                class="active-btn"
                class:is-active={zone.isActive}
                title={zone.isActive ? 'Zone active — click to pause' : 'Zone paused — click to activate'}
                on:click={() => toggleActive(zone)}
              >
                {zone.isActive ? '● Active' : '○ Paused'}
              </button>
            </div>
            <button class="btn btn-ghost btn-sm" on:click={() => deleteZone(zone)}>Delete</button>
          </div>

          <div class="zone-details">
            <div class="zone-stat">
              <span class="label">Duration</span>
              <strong>{zone.durationMinutes} min</strong>
            </div>
            <div class="zone-stat">
              <span class="label">Frequency</span>
              <strong>Every {zone.frequencyDays} days</strong>
            </div>
            {#if zone.gallonsPerRun}
              <div class="zone-stat">
                <span class="label">Volume</span>
                <strong>{zone.gallonsPerRun} gal/run</strong>
              </div>
            {/if}
          </div>

          <div class="zone-ha">
            <span class="label">Home Assistant binding</span>
            {#if zone.haEntityId}
              {@const meta = syncMeta(zone.id)}
              <div class="ha-bound">
                <code>{zone.haEntityId}</code>
                {#if zone.haControllerId || zone.haZoneId}
                  <span class="ha-tag">{zone.haControllerId}·{zone.haZoneId}</span>
                {/if}
                {#if meta}
                  <span class="ha-tag" class:is-ok={meta.controllable} title={meta.controllable ? 'Controllable from GP (switch entity)' : 'Read-only IU reflector — re-link to a switch entity to enable control'}>
                    {meta.controllable ? 'controllable' : 'state-only'}
                  </span>
                  <span class="ha-tag wd-{meta.wateringDecision}" title="Today's watering decision (derived from HA)">
                    {meta.wateringDecision}
                  </span>
                {/if}
                {#if zone.haLastReportedState}
                  <span class="ha-state" class:is-on={/^(on|true|active|open)$/i.test(zone.haLastReportedState)}>
                    {zone.haLastReportedState}
                  </span>
                {/if}
                <button class="btn btn-ghost btn-sm" on:click={() => bindHa(zone, '')}>Unlink</button>
              </div>
            {:else}
              <div class="ha-bind-row">
                <input
                  class="ha-input"
                  placeholder="switch.e_w_front_walls or binary_sensor.irrigation_unlimited_c1_z1…"
                  value=""
                  on:change={(e) => bindHa(zone, (e.currentTarget as HTMLInputElement).value)}
                />
              </div>
            {/if}
          </div>

          {#if zone.haEntityId}
            {@const meta = syncMeta(zone.id)}
            {#if meta?.controllable}
              <div class="zone-control">
                {#if zone.wateringStatus === 'watering'}
                  <button class="btn btn-danger btn-sm" on:click={() => stopWatering(zone)} disabled={watering[zone.id] === 'stopping'}>
                    {watering[zone.id] === 'stopping' ? 'Stopping…' : '■ Stop watering'}
                  </button>
                {:else}
                  <button class="btn btn-primary btn-sm" on:click={() => startWatering(zone)} disabled={watering[zone.id] === 'starting'}>
                    {watering[zone.id] === 'starting' ? 'Starting…' : '▶ Start watering'}
                  </button>
                {/if}
              </div>
            {/if}
          {/if}

          {#if zone.scheduleDays.length > 0}
            <div class="zone-schedule">
              {#each DAYS as day}
                <span class="day-dot" class:is-scheduled={zone.scheduleDays.includes(day)}>{day}</span>
              {/each}
            </div>
          {/if}

          {#if zone.notes}
            <p class="zone-notes">{zone.notes}</p>
          {/if}
        </div>
      {/each}
    </div>

    {#if syncStatus}
      <div class="crosswalk card">
        <h3>SI bucket → IU entity → GP zone cross-walk</h3>
        <p class="crosswalk-sub">
          Live mapping for watering driver <code>{syncStatus.wateringDriver}</code>.
          One SI bucket may cover several IU zones; some IU zones share a bucket.
        </p>
        <div class="crosswalk-cols">
          {#each Object.entries(syncStatus.controllers) as [cid, ctrl]}
            {#if ctrl}
              <div class="crosswalk-col">
                <div class="crosswalk-col-head">
                  <strong>{cid}</strong>
                  <span class="crosswalk-meta">{ctrl.zoneCount ?? 0} IU zones · {ctrl.sequences.length} sequence(s)</span>
                  <span class="ha-tag" class:is-ok={ctrl.status === 'running'}>{ctrl.status ?? 'idle'}</span>
                </div>
                <table class="crosswalk-table">
                  <thead>
                    <tr><th>GP zone</th><th>IU entity</th><th>SI bucket</th><th>ctrl</th></tr>
                  </thead>
                  <tbody>
                    {#each syncStatus.zones.filter(z => z.haControllerId === cid) as z}
                      <tr>
                        <td><code>{z.name}</code></td>
                        <td>{z.haZoneId ? `${cid}_${z.haZoneId}` : (z.iuEntityId ?? '—')}</td>
                        <td>{#if z.siBucketEntityId}<code>{z.siBucketEntityId}</code>{:else}—{/if}</td>
                        <td class="crosswalk-ctrl">{z.haControllerId}{z.haZoneId ? `·${z.haZoneId}` : ''}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {/if}
          {/each}
        </div>
      </div>
    {/if}

    {#if syncStatus?.rain}
      <div class="workflow card">
        <h3>Daily watering workflow (SI → schedule → execution)</h3>
        <p class="workflow-sub">Read-only insight from Home Assistant. GP is a viewer + manual override; HA owns the schedule.</p>
        <div class="workflow-grid">
          <div class="wf-stat">
            <span class="label">WS90 daily rain (piezo)</span>
            <strong>{syncStatus.rain.dailyRainIn ?? '—'} in</strong>
          </div>
          <div class="wf-stat">
            <span class="label">WS90 24h rain</span>
            <strong>{syncStatus.rain.rain24hIn ?? '—'} in</strong>
          </div>
          <div class="wf-stat">
            <span class="label">Rain intensity</span>
            <strong class:wf-warn={syncStatus.rain.rainfallIntensity && syncStatus.rain.rainfallIntensity !== 'No Rain'}>{syncStatus.rain.rainfallIntensity ?? '—'}</strong>
          </div>
          <div class="wf-stat">
            <span class="label">WS90 credited rain</span>
            <strong>{syncStatus.rain.ws90CreditedRainIn ?? '—'} in</strong>
          </div>
          <div class="wf-stat">
            <span class="label">Skip threshold</span>
            <strong>{syncStatus.rain.skipThresholdIn ?? '—'} in</strong>
          </div>
          <div class="wf-stat">
            <span class="label">SI bucket visibility</span>
            <strong class="wf-warn">not exposed as HA entity</strong>
          </div>
        </div>
        <div class="workflow-steps">
          <span class="wf-step">1 · WS90 rain → SI bucket credit</span>
          <span class="wf-step">2 · Daily SI recalc</span>
          <span class="wf-step">3 · SI drives morning durations</span>
          <span class="wf-step">4 · IU executes sequences</span>
          <span class="wf-step">5 · IU credits bucket back</span>
        </div>
        {#if syncStatus.rain.lastUpdated}<div class="wf-updated">rain data @ {syncStatus.rain.lastUpdated}</div>{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .zones-grid { display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px; }
  .zone-card { transition:all var(--transition); }
  .zone-card:hover { box-shadow:var(--shadow-md);border-color:var(--border-strong);transform:translateY(-2px); }
  .zone-card.is-inactive { opacity:0.5; }
  .zone-header { display:flex;align-items:center;gap:12px;margin-bottom:12px; }
  .zone-method-icon { width:40px;height:40px;border-radius:var(--r2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0; }
  .zone-info { flex:1; }
  .zone-name { display:block;font-size:14.5px;font-weight:600; }
  .zone-method { font-size:11px;color:var(--text-soft);text-transform:capitalize;margin-top:1px; }

  .active-btn { padding:4px 12px;border-radius:20px;font-size:11px;font-weight:600;border:1px solid var(--border-strong);background:var(--bg);color:var(--text-soft);cursor:pointer;white-space:nowrap;transition:all var(--transition); }
  .active-btn.is-active { background:rgba(74,124,50,0.1);color:var(--leaf);border-color:var(--leaf); }

  .zone-details { display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px; }
  .zone-stat .label { margin-bottom:3px; }
  .zone-stat strong { font-size:14.5px; }

  .zone-schedule { display:flex;gap:4px;flex-wrap:wrap; }
  .day-dot { padding:3px 7px;border-radius:var(--r);font-size:10px;font-weight:700;background:rgba(255,255,255,0.4);border:1px solid var(--border);color:var(--text-soft);transition:all var(--transition); }
  .day-dot.is-scheduled { background:rgba(79,138,105,0.18);color:var(--accent);border-color:rgba(79,138,105,0.3);box-shadow:var(--shadow-xs); }

  .zone-notes { font-size:12px;color:var(--text-soft);margin-top:10px;font-style:italic;line-height:1.5; }

  .zone-ha { margin:10px 0;padding:10px;background:var(--bg-raised);border:1px solid var(--border);border-radius:var(--r2); }
  .zone-ha .label { display:block;margin-bottom:5px;font-size:11px;font-weight:600;color:var(--text-soft);text-transform:uppercase;letter-spacing:0.03em; }
  .ha-bound { display:flex;align-items:center;gap:8px;flex-wrap:wrap; }
  .ha-bound code { font-family:var(--mono,monospace);font-size:12px;background:var(--bg);padding:3px 8px;border-radius:6px;border:1px solid var(--border); }
  .ha-state { font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;background:rgba(120,120,120,0.15);color:var(--text-soft);text-transform:uppercase; }
  .ha-state.is-on { background:rgba(74,124,50,0.16);color:var(--leaf); }
  .ha-tag { font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:20px;background:rgba(120,120,120,0.15);color:var(--text-soft);text-transform:uppercase;letter-spacing:0.02em; }
  .ha-tag.is-ok { background:rgba(74,124,50,0.16);color:var(--leaf); }
  .ha-input { width:100%;font-family:var(--mono,monospace);font-size:12px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg); }
  .ha-input:focus { outline:2px solid var(--accent);outline-offset:0; }
  .zone-control { margin:10px 0;display:flex;gap:8px; }

  .day-chip { padding:5px 10px;border-radius:var(--r);font-size:12px;font-weight:600;border:1px solid var(--border-strong);background:var(--bg-raised);color:var(--text);cursor:pointer;transition:all var(--transition); }
  .day-chip:hover { background:var(--paper); }
  .day-chip.is-active { background:var(--sky);color:#fff;border-color:transparent;box-shadow:var(--shadow-xs); }

  .empty-state { padding:48px 32px;text-align:center; }
  .empty-state h3 { margin-bottom:10px;font-size:18px; }
  .empty-state p { color:var(--text-soft);font-size:13.5px;max-width:420px;margin:0 auto;line-height:1.6; }

  .crosswalk { padding:20px;margin-top:22px; }
  .crosswalk h3 { font-size:15px;margin-bottom:4px; }
  .crosswalk-sub { font-size:12px;color:var(--text-soft);margin-bottom:14px;line-height:1.5; }
  .crosswalk-sub code { font-family:var(--mono,monospace);font-size:11px;background:var(--bg);padding:1px 6px;border-radius:5px;border:1px solid var(--border); }
  .crosswalk-cols { display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px; }
  .crosswalk-col { background:var(--bg-raised);border:1px solid var(--border);border-radius:var(--r2);padding:12px; }
  .crosswalk-col-head { display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px; }
  .crosswalk-col-head strong { font-size:13px; }
  .crosswalk-meta { font-size:11px;color:var(--text-soft); }
  .crosswalk-table { width:100%;border-collapse:collapse;font-size:11.5px; }
  .crosswalk-table th { text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:0.03em;color:var(--text-soft);padding:4px 6px;border-bottom:1px solid var(--border); }
  .crosswalk-table td { padding:5px 6px;border-bottom:1px solid var(--border);vertical-align:top; }
  .crosswalk-table code { font-family:var(--mono,monospace);font-size:10.5px;background:var(--bg);padding:1px 5px;border-radius:5px;border:1px solid var(--border); }
  .crosswalk-ctrl { color:var(--accent);font-weight:600;white-space:nowrap; }
  .wd-approved { background:rgba(74,124,50,0.16);color:var(--leaf); }
  .wd-skip_rain { background:rgba(180,120,40,0.18);color:var(--amber,#c98a2b); }
  .wd-watch_bucket { background:rgba(120,120,120,0.18);color:var(--text-soft); }
  .wd-manual { background:rgba(79,138,200,0.16);color:var(--sky,#4f8ac8); }

  .workflow { padding:20px;margin-top:22px; }
  .workflow h3 { font-size:15px;margin-bottom:4px; }
  .workflow-sub { font-size:12px;color:var(--text-soft);margin-bottom:14px;line-height:1.5; }
  .workflow-grid { display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:14px; }
  .wf-stat { background:var(--bg-raised);border:1px solid var(--border);border-radius:var(--r2);padding:10px 12px; }
  .wf-stat .label { display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:0.03em;color:var(--text-soft);margin-bottom:4px; }
  .wf-stat strong { font-size:15px; }
  .wf-warn { color:var(--amber,#c98a2b); }
  .workflow-steps { display:flex;flex-wrap:wrap;gap:6px; }
  .wf-step { font-size:11px;font-weight:600;padding:4px 10px;border-radius:20px;background:rgba(79,138,105,0.12);color:var(--accent);border:1px solid rgba(79,138,105,0.25); }
  .wf-updated { font-size:11px;color:var(--text-soft);margin-top:10px; }
</style>
