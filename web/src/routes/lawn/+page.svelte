<script lang="ts">
  import { onMount } from 'svelte';
  import SatelliteView from '$lib/components/SatelliteView.svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import type { Task, Observation, Garden, LawnZone } from '$lib/types.js';

  type TurfType = 'kentucky-bluegrass' | 'fine-fescue' | 'tall-fescue' | 'rye-mix';
  type SoilType = 'clay' | 'loam' | 'sand';
  type IssueType = 'weed' | 'disease' | 'insect' | 'traffic' | 'drought' | 'other';

  let loading = false;
  let syncing = false;
  let lawnTasks: Task[] = [];
  let lawnLogs: Observation[] = [];
  let garden: Garden | null = null;
  let lawnZones: LawnZone[] = [];

  $: activeGardenId = $settingsStore.activeGardenId;

  const profile = {
    lawnAreaSqFt: 5000,
    turfType: 'kentucky-bluegrass' as TurfType,
    soilType: 'loam' as SoilType,
    shadePercent: 20,
    hasIrrigation: true,
  };

  const mowForm = {
    date: new Date().toISOString().slice(0, 10),
    heightIn: 3.25,
    clippings: 'mulched',
    notes: '',
  };

  const fertForm = {
    date: new Date().toISOString().slice(0, 10),
    productName: 'Slow-release lawn fertilizer',
    nPercent: 24,
    targetNPerK: 0.75,
    notes: '',
  };

  const waterForm = {
    date: new Date().toISOString().slice(0, 10),
    appliedInches: 0.5,
    runtimeMin: 35,
    notes: '',
  };

  const issueForm = {
    date: new Date().toISOString().slice(0, 10),
    issueType: 'weed' as IssueType,
    severity: 2,
    notes: '',
    photoUrl: '',
  };

  const sources = [
    {
      label: 'UMN Lawn Care Hub',
      url: 'https://extension.umn.edu/lawns-and-landscapes/lawn-care',
      note: 'Master index for Minnesota lawn care practices and diagnostics.',
    },
    {
      label: 'UMN Mowing Practices',
      url: 'https://extension.umn.edu/lawn-care/mowing-practices-healthy-lawns',
      note: 'Supports 3 in+ mowing height and one-third rule guidance used in this module.',
    },
    {
      label: 'UMN Fertilizing Lawns',
      url: 'https://extension.umn.edu/lawn-care/fertilizing-lawns',
      note: 'Basis for nutrient-first planning and soil-test emphasis.',
    },
    {
      label: 'UMN Water-Saving Strategies',
      url: 'https://extension.umn.edu/lawn-care/water-saving-strategies-home-lawns',
      note: 'Guidance for deeper, less frequent irrigation and system auditing.',
    },
    {
      label: 'UMN Lawn Renovation Guide',
      url: 'https://extension.umn.edu/lawn-care/renovating-lawn-quality-and-sustainability',
      note: 'Best timing and workflow for overseeding and renovation planning.',
    },
    {
      label: 'UW Turf Diagnostic Lab',
      url: 'https://tdl.wisc.edu/',
      note: 'Reference model for disease identification workflows and sample submission features.',
    },
    {
      label: 'Purdue Turf Homeowner Resources',
      url: 'https://turf.purdue.edu/homeowner-resources/',
      note: 'Deep weed/disease content that informs feature expansion roadmap.',
    },
  ];

  const roadmap = [
    {
      feature: 'Soil-Test and Lab Integration',
      why: 'Import pH/OM/NPK and auto-generate correction plans (lime, sulfur, nutrient rates).',
      priority: 'High',
    },
    {
      feature: 'Weather-Triggered Irrigation Automation',
      why: 'Use ET/rain forecasts to adjust weekly runtime instead of fixed schedules.',
      priority: 'High',
    },
    {
      feature: 'Weed and Disease Visual ID Assistant',
      why: 'Capture symptom photos and match to extension-verified diagnoses with confidence scoring.',
      priority: 'High',
    },
    {
      feature: 'Herbicide/Fungicide Product Ledger',
      why: 'Track active ingredients, REI, reseeding windows, and legal label compliance by zone.',
      priority: 'High',
    },
    {
      feature: 'Turf Species Zone Planner',
      why: 'Recommend seed mix by sun/shade/traffic and USDA zone for durable lawns.',
      priority: 'Medium',
    },
    {
      feature: 'Sprinkler Catch-Can Audit Wizard',
      why: 'Map DU (distribution uniformity) and convert inch targets into zone-by-zone runtimes.',
      priority: 'Medium',
    },
    {
      feature: 'Compaction and Thatch Program',
      why: 'Score compaction risk and schedule aeration/dethatching only when warranted.',
      priority: 'Medium',
    },
    {
      feature: 'Lawn + Garden Water Budget',
      why: 'One dashboard for total property irrigation load across turf, beds, and orchards.',
      priority: 'Medium',
    },
    {
      feature: 'Pollinator-Friendly Lawn Modes',
      why: 'Blend reduced-mow zones, clover integration, and no-mow strips without losing usability.',
      priority: 'Medium',
    },
    {
      feature: 'Cost and Input Analytics',
      why: 'Track spend, labor hours, and carbon impact per 1,000 sq ft to guide decisions.',
      priority: 'Low',
    },
  ];

  $: seasonalActionWindow = getSeasonalWindow();
  $: weeklyWaterTarget = recommendedWaterInches(profile.soilType, profile.shadePercent);
  $: last30Mows = lawnLogs.filter((l) => {
    if (!l.tags.includes('lawn') || !l.tags.includes('mowing')) return false;
    const deltaDays = (Date.now() - new Date(l.observationDate).getTime()) / (1000 * 60 * 60 * 24);
    return deltaDays <= 30;
  });
  $: avgMowHeight = averageMowHeight(last30Mows);
  $: fertilizerEventsThisYear = lawnLogs.filter((l) => {
    if (!l.tags.includes('lawn') || !l.tags.includes('fertilizer')) return false;
    return new Date(l.observationDate).getFullYear() === new Date().getFullYear();
  });

  onMount(async () => {
    await loadLawnData();
  });

  $: if (activeGardenId) {
    loadLawnData();
  }

  function toIsoDate(y: number, m: number, d: number) {
    return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  }

  function getSeasonalWindow() {
    const year = new Date().getFullYear();
    return {
      preEmergentStart: toIsoDate(year, 4, 10),
      springNFeed: toIsoDate(year, 5, 15),
      earlySummerAudit: toIsoDate(year, 6, 15),
      fallOverseedStart: toIsoDate(year, 8, 15),
      fallOverseedEnd: toIsoDate(year, 9, 20),
      fallNitrogenFinal: toIsoDate(year, 10, 20),
    };
  }

  function recommendedWaterInches(soil: SoilType, shadePercent: number) {
    let base = 1;
    if (soil === 'clay') base = 0.75;
    if (soil === 'sand') base = 1.1;
    if (shadePercent > 40) base -= 0.15;
    return Math.max(0.5, Math.min(1.2, Number(base.toFixed(2))));
  }

  function averageMowHeight(logs: Observation[]) {
    const heights = logs
      .map((log) => {
        const match = /height=(\d+(?:\.\d+)?)/.exec(log.body);
        return match ? Number(match[1]) : null;
      })
      .filter((v): v is number => v !== null);

    if (heights.length === 0) return null;
    const avg = heights.reduce((a, b) => a + b, 0) / heights.length;
    return Number(avg.toFixed(2));
  }

  async function loadLawnData() {
    if (!activeGardenId || syncing) return;
    loading = true;
    syncing = true;
    try {
      const [activeGarden, allTasks, allObs] = await Promise.all([
        api.gardens.get(activeGardenId),
        api.tasks.list({ gardenId: activeGardenId }),
        api.observations.list({ gardenId: activeGardenId }),
      ]);

      lawnZones = await api.gardens.lawnZones.list(activeGardenId);
      garden = activeGarden;

      lawnTasks = allTasks
        .filter((t) => t.title.toLowerCase().includes('lawn') || t.notes.toLowerCase().includes('lawn') || t.notes.toLowerCase().includes('turf'))
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));

      lawnLogs = allObs
        .filter((o) => o.tags.includes('lawn') || o.body.toLowerCase().includes('lawn') || o.body.toLowerCase().includes('turf'))
        .sort((a, b) => b.observationDate.localeCompare(a.observationDate));
    } catch (e: unknown) {
      toast(`Failed to load lawn records: ${(e as Error).message}`, 'error');
    } finally {
      loading = false;
      syncing = false;
    }
  }

  async function logMowing() {
    if (!activeGardenId) return toast('Select a garden first in the sidebar.', 'error');
    try {
      await api.observations.create({
        gardenId: activeGardenId,
        observationDate: mowForm.date,
        body: `Lawn mowing completed; height=${mowForm.heightIn}; clippings=${mowForm.clippings}; notes=${mowForm.notes}`,
        tags: ['lawn', 'mowing', `height-${mowForm.heightIn.toFixed(2)}`],
      });
      mowForm.notes = '';
      toast('Mowing log saved.', 'success');
      await loadLawnData();
    } catch (e: unknown) {
      toast(`Could not save mowing log: ${(e as Error).message}`, 'error');
    }
  }

  async function logFertilizer() {
    if (!activeGardenId) return toast('Select a garden first in the sidebar.', 'error');
    const areaK = profile.lawnAreaSqFt / 1000;
    const actualN = areaK * fertForm.targetNPerK;
    const productLb = fertForm.nPercent > 0
      ? Number((actualN / (fertForm.nPercent / 100)).toFixed(2))
      : 0;

    try {
      await api.observations.create({
        gardenId: activeGardenId,
        observationDate: fertForm.date,
        body: `Lawn fertilizer applied; product=${fertForm.productName}; targetNlbPerK=${fertForm.targetNPerK}; areaSqFt=${profile.lawnAreaSqFt}; actualNlb=${actualN.toFixed(2)}; productLbs=${productLb}; notes=${fertForm.notes}`,
        tags: ['lawn', 'fertilizer', `nrate-${fertForm.targetNPerK.toFixed(2)}`],
      });

      await api.tasks.create({
        gardenId: activeGardenId,
        category: 'water',
        title: 'Lawn: Water-in fertilizer application',
        dueDate: fertForm.date,
        priority: 2,
        notes: 'Lawn follow-up task. Water lightly after nutrient application per product label.',
      });

      fertForm.notes = '';
      toast(`Fertilizer logged. Apply ${productLb} lb product total.`, 'success');
      await loadLawnData();
    } catch (e: unknown) {
      toast(`Could not save fertilizer entry: ${(e as Error).message}`, 'error');
    }
  }

  async function logIrrigation() {
    if (!activeGardenId) return toast('Select a garden first in the sidebar.', 'error');
    try {
      await api.observations.create({
        gardenId: activeGardenId,
        observationDate: waterForm.date,
        body: `Lawn irrigation run; appliedInches=${waterForm.appliedInches}; runtimeMin=${waterForm.runtimeMin}; notes=${waterForm.notes}`,
        tags: ['lawn', 'irrigation'],
      });
      waterForm.notes = '';
      toast('Irrigation log saved.', 'success');
      await loadLawnData();
    } catch (e: unknown) {
      toast(`Could not save irrigation log: ${(e as Error).message}`, 'error');
    }
  }

  async function logIssue() {
    if (!activeGardenId) return toast('Select a garden first in the sidebar.', 'error');
    try {
      await api.observations.create({
        gardenId: activeGardenId,
        observationDate: issueForm.date,
        body: `Lawn issue observed; type=${issueForm.issueType}; severity=${issueForm.severity}; notes=${issueForm.notes}`,
        photoUrls: issueForm.photoUrl ? [issueForm.photoUrl] : [],
        tags: ['lawn', 'issue', issueForm.issueType, `severity-${issueForm.severity}`],
      });

      await api.tasks.create({
        gardenId: activeGardenId,
        category: 'other',
        title: `Lawn: Investigate ${issueForm.issueType}`,
        dueDate: issueForm.date,
        priority: issueForm.severity >= 4 ? 1 : 2,
        notes: 'Review extension guidance and decide treatment threshold before action.',
      });

      issueForm.notes = '';
      issueForm.photoUrl = '';
      toast('Lawn issue logged and follow-up task created.', 'success');
      await loadLawnData();
    } catch (e: unknown) {
      toast(`Could not save issue: ${(e as Error).message}`, 'error');
    }
  }

  async function seedSeasonalPlan() {
    if (!activeGardenId) return toast('Select a garden first in the sidebar.', 'error');
    const y = new Date().getFullYear();
    const tasks: Partial<Task>[] = [
      {
        gardenId: activeGardenId,
        category: 'other',
        title: 'Lawn: Spring mower tune-up and blade sharpening',
        dueDate: toIsoDate(y, 4, 1),
        priority: 2,
        notes: 'Lawn system task. Verify blade sharpness and mowing deck level before first cut.',
      },
      {
        gardenId: activeGardenId,
        category: 'spray',
        title: 'Lawn: Optional pre-emergent timing check (crabgrass)',
        dueDate: seasonalActionWindow.preEmergentStart,
        priority: 2,
        notes: 'Apply only if needed and label permits. Do not apply before planned overseeding windows.',
      },
      {
        gardenId: activeGardenId,
        category: 'fertilize',
        title: 'Lawn: Spring fertility check and light feed',
        dueDate: seasonalActionWindow.springNFeed,
        priority: 2,
        notes: 'Use soil test guidance first. Favor moderate N and avoid excessive spring push.',
      },
      {
        gardenId: activeGardenId,
        category: 'water',
        title: 'Lawn: Irrigation audit (catch-can test)',
        dueDate: seasonalActionWindow.earlySummerAudit,
        priority: 2,
        notes: 'Measure distribution uniformity and recalibrate runtimes by zone.',
      },
      {
        gardenId: activeGardenId,
        category: 'plant',
        title: 'Lawn: Core aeration + overseed window opens',
        dueDate: seasonalActionWindow.fallOverseedStart,
        priority: 1,
        notes: 'Primary cool-season renovation window per UMN guidance (mid-Aug to mid-Sep).',
      },
      {
        gardenId: activeGardenId,
        category: 'fertilize',
        title: 'Lawn: Final fall nitrogen application',
        dueDate: seasonalActionWindow.fallNitrogenFinal,
        priority: 1,
        notes: 'Late-season N supports spring green-up in cool-season turf.',
      },
    ];

    try {
      await api.tasks.bulkCreate(tasks);
      toast('Seasonal lawn plan tasks added.', 'success');
      await loadLawnData();
    } catch (e: unknown) {
      toast(`Could not seed lawn plan: ${(e as Error).message}`, 'error');
    }
  }

  async function createZoneFromBoundary() {
    if (!activeGardenId || !garden?.boundaryGeoJson) {
      toast('Draw or import lot lines first in Map view.', 'error');
      return;
    }

    try {
      const created = await api.gardens.lawnZones.create(activeGardenId, {
        name: `Main Lawn ${lawnZones.length + 1}`,
        boundaryGeoJson: garden.boundaryGeoJson,
        turfType: profile.turfType,
        shadePercent: profile.shadePercent,
        notes: 'Created from saved lot boundary.',
      });
      lawnZones = [created, ...lawnZones];
      toast('Lawn zone created from boundary.', 'success');
    } catch (e: unknown) {
      toast(`Could not create lawn zone: ${(e as Error).message}`, 'error');
    }
  }

  async function createZoneFromDrawnPolygon(e: CustomEvent<{ boundaryGeoJson: string; areaFt: number }>) {
    if (!activeGardenId) return;

    const defaultName = `Drawn Zone ${lawnZones.length + 1}`;
    const name = prompt('Name this lawn zone', defaultName)?.trim();
    if (!name) return;

    try {
      const created = await api.gardens.lawnZones.create(activeGardenId, {
        name,
        boundaryGeoJson: e.detail.boundaryGeoJson,
        turfType: profile.turfType,
        shadePercent: profile.shadePercent,
        notes: `Drawn on satellite map (${e.detail.areaFt.toLocaleString()} ft²).`,
      });
      lawnZones = [created, ...lawnZones];
      toast(`Lawn zone created from drawing (${e.detail.areaFt.toLocaleString()} ft²).`, 'success');
    } catch (err: unknown) {
      toast(`Could not create drawn zone: ${(err as Error).message}`, 'error');
    }
  }

  async function renameZone(zone: LawnZone) {
    if (!activeGardenId) return;
    const name = prompt('Rename lawn zone', zone.name)?.trim();
    if (!name || name === zone.name) return;

    try {
      const updated = await api.gardens.lawnZones.update(activeGardenId, zone.id, { name });
      lawnZones = lawnZones.map((z) => (z.id === zone.id ? updated : z));
      toast('Zone renamed.', 'success');
    } catch (e: unknown) {
      toast(`Could not rename zone: ${(e as Error).message}`, 'error');
    }
  }

  async function deleteZone(zone: LawnZone) {
    if (!activeGardenId) return;
    if (!confirm(`Delete lawn zone \"${zone.name}\"?`)) return;

    try {
      await api.gardens.lawnZones.delete(activeGardenId, zone.id);
      lawnZones = lawnZones.filter((z) => z.id !== zone.id);
      toast('Zone deleted.', 'success');
    } catch (e: unknown) {
      toast(`Could not delete zone: ${(e as Error).message}`, 'error');
    }
  }
</script>

<div class="page">
  <header class="hero card">
    <div>
      <p class="eyebrow">Lawn Care</p>
      <h1>Comprehensive Lawn Operations</h1>
      <p class="lede">
        Plan, schedule, and log mowing, fertility, irrigation, and turf issues in one place.
        This module stores entries in existing task and observation systems so lawn and garden management stay unified.
      </p>
    </div>
    <div class="hero-stats">
      <div>
        <span class="k">Mows (30d)</span>
        <strong>{last30Mows.length}</strong>
      </div>
      <div>
        <span class="k">Avg Height</span>
        <strong>{avgMowHeight ? `${avgMowHeight.toFixed(2)} in` : '—'}</strong>
      </div>
      <div>
        <span class="k">Fert Apps (YTD)</span>
        <strong>{fertilizerEventsThisYear.length}</strong>
      </div>
      <div>
        <span class="k">Water Target</span>
        <strong>{weeklyWaterTarget.toFixed(2)} in/wk</strong>
      </div>
    </div>
  </header>

  <section class="card">
    <h2>Parcel and Satellite Context</h2>
    {#if garden?.lat && garden?.lng}
      <div class="map-shell">
        <SatelliteView
          lat={garden.lat}
          lng={garden.lng}
          locationName={garden.locationName ?? ''}
          boundaryGeoJson={garden.boundaryGeoJson ?? ''}
          showDrawingTools={true}
          saveButtonLabel={'Save as lawn zone'}
          showDeleteSavedButton={false}
          showGridOverlay={true}
          gridRows={garden.gridRows}
          gridCols={garden.gridCols}
          geoOriginLat={garden.geoOriginLat ?? null}
          geoOriginLng={garden.geoOriginLng ?? null}
          geoMetersPerCell={garden.geoMetersPerCell ?? null}
          geoRotationDeg={garden.geoRotationDeg ?? 0}
          on:polygonSaved={createZoneFromDrawnPolygon}
        />
      </div>
      <p class="hint">Lot lines are edited in Map view. Here, draw inside the parcel and use "Save as lawn zone" to capture turf management zones.</p>
    {:else if activeGardenId}
      <p class="hint">Set a garden location in Settings to enable satellite imagery and lot-line overlays.</p>
    {:else}
      <p class="hint">Select a garden first to load parcel context.</p>
    {/if}
  </section>

  <section class="card">
    <h2>Lawn Zones</h2>
    <p class="hint">Use zones to track turf strategy, irrigation mapping, and input rates by area.</p>
    <div class="zone-actions">
      <button class="btn btn-primary" on:click={createZoneFromBoundary} disabled={!garden?.boundaryGeoJson}>
        Create Zone from Saved Boundary
      </button>
    </div>
    {#if lawnZones.length === 0}
      <p class="hint">No zones yet. Create one from your saved lot boundary to start structured lawn management.</p>
    {:else}
      <ul class="list">
        {#each lawnZones as zone}
          <li>
            <div>
              <strong>{zone.name}</strong>
              <p>{zone.turfType} • shade {zone.shadePercent}% {zone.notes ? `• ${zone.notes}` : ''}</p>
            </div>
            <div class="row-actions">
              <button class="btn btn-ghost btn-sm" on:click={() => renameZone(zone)}>Rename</button>
              <button class="btn btn-ghost btn-sm danger" on:click={() => deleteZone(zone)}>Delete</button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="grid two-up">
    <article class="card">
      <h2>Program Profile</h2>
      <div class="form-grid">
        <label>
          Lawn area (sq ft)
          <input type="number" min="100" step="100" bind:value={profile.lawnAreaSqFt} />
        </label>
        <label>
          Turf type
          <select bind:value={profile.turfType}>
            <option value="kentucky-bluegrass">Kentucky bluegrass</option>
            <option value="fine-fescue">Fine fescue blend</option>
            <option value="tall-fescue">Tall fescue blend</option>
            <option value="rye-mix">Bluegrass/rye mix</option>
          </select>
        </label>
        <label>
          Soil profile
          <select bind:value={profile.soilType}>
            <option value="clay">Clay / slow infiltration</option>
            <option value="loam">Loam / balanced</option>
            <option value="sand">Sandy / fast drainage</option>
          </select>
        </label>
        <label>
          Shade (%)
          <input type="number" min="0" max="100" step="5" bind:value={profile.shadePercent} />
        </label>
      </div>
      <p class="hint">
        UMN-based baseline: keep mowing height at 3 in+ for cool-season lawns, use deeper and less frequent irrigation,
        and prioritize late-summer renovation for overseeding.
      </p>
      <button class="btn btn-primary" on:click={seedSeasonalPlan}>Seed Seasonal Lawn Tasks</button>
    </article>

    <article class="card">
      <h2>Seasonal Window</h2>
      <ul class="timeline">
        <li><span>Pre-emergent timing check</span><b>{seasonalActionWindow.preEmergentStart}</b></li>
        <li><span>Spring light feed</span><b>{seasonalActionWindow.springNFeed}</b></li>
        <li><span>Irrigation audit</span><b>{seasonalActionWindow.earlySummerAudit}</b></li>
        <li><span>Overseed + aerate start</span><b>{seasonalActionWindow.fallOverseedStart}</b></li>
        <li><span>Overseed window end</span><b>{seasonalActionWindow.fallOverseedEnd}</b></li>
        <li><span>Final fall nitrogen</span><b>{seasonalActionWindow.fallNitrogenFinal}</b></li>
      </ul>
      <p class="hint">Dates are auto-generated for this year and can be adjusted as tasks after creation.</p>
    </article>
  </section>

  <section class="grid two-up">
    <article class="card">
      <h2>Log Mowing</h2>
      <div class="form-grid">
        <label>Date <input type="date" bind:value={mowForm.date} /></label>
        <label>Mowing height (in) <input type="number" min="2" max="5" step="0.25" bind:value={mowForm.heightIn} /></label>
        <label>
          Clippings
          <select bind:value={mowForm.clippings}>
            <option value="mulched">Mulched in place</option>
            <option value="bagged">Bagged/removed</option>
            <option value="side-discharge">Side discharge</option>
          </select>
        </label>
        <label class="full">Notes <textarea rows="2" bind:value={mowForm.notes}></textarea></label>
      </div>
      <button class="btn btn-primary" on:click={logMowing}>Save Mow Log</button>
    </article>

    <article class="card">
      <h2>Log Fertilizer</h2>
      <div class="form-grid">
        <label>Date <input type="date" bind:value={fertForm.date} /></label>
        <label>Product <input bind:value={fertForm.productName} /></label>
        <label>N% <input type="number" min="1" max="46" bind:value={fertForm.nPercent} /></label>
        <label>Target N lb / 1,000 sq ft <input type="number" min="0.1" max="1.5" step="0.05" bind:value={fertForm.targetNPerK} /></label>
        <label class="full">Notes <textarea rows="2" bind:value={fertForm.notes}></textarea></label>
      </div>
      <button class="btn btn-primary" on:click={logFertilizer}>Save Fertilizer Log</button>
    </article>

    <article class="card">
      <h2>Log Irrigation</h2>
      <div class="form-grid">
        <label>Date <input type="date" bind:value={waterForm.date} /></label>
        <label>Applied water (in) <input type="number" min="0.1" max="2" step="0.05" bind:value={waterForm.appliedInches} /></label>
        <label>Runtime (minutes) <input type="number" min="1" max="240" step="1" bind:value={waterForm.runtimeMin} /></label>
        <label class="full">Notes <textarea rows="2" bind:value={waterForm.notes}></textarea></label>
      </div>
      <p class="hint">Weekly target from profile: <b>{weeklyWaterTarget.toFixed(2)} in</b>. Use logs to compare target vs actual.</p>
      <button class="btn btn-primary" on:click={logIrrigation}>Save Irrigation Log</button>
    </article>

    <article class="card">
      <h2>Log Weed / Disease / Insect Issue</h2>
      <div class="form-grid">
        <label>Date <input type="date" bind:value={issueForm.date} /></label>
        <label>
          Issue type
          <select bind:value={issueForm.issueType}>
            <option value="weed">Weed</option>
            <option value="disease">Disease</option>
            <option value="insect">Insect</option>
            <option value="traffic">Traffic stress</option>
            <option value="drought">Drought stress</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>Severity (1-5) <input type="number" min="1" max="5" bind:value={issueForm.severity} /></label>
        <label>Photo URL (optional) <input bind:value={issueForm.photoUrl} placeholder="https://..." /></label>
        <label class="full">Notes <textarea rows="2" bind:value={issueForm.notes}></textarea></label>
      </div>
      <button class="btn btn-primary" on:click={logIssue}>Save Issue Log</button>
    </article>
  </section>

  <section class="grid two-up">
    <article class="card">
      <h2>Upcoming Lawn Tasks</h2>
      {#if loading}
        <p>Loading lawn tasks…</p>
      {:else if lawnTasks.length === 0}
        <p>No lawn-specific tasks yet. Use "Seed Seasonal Lawn Tasks" to generate a full program.</p>
      {:else}
        <ul class="list">
          {#each lawnTasks.slice(0, 14) as task}
            <li>
              <div>
                <strong>{task.title}</strong>
                <p>{task.notes}</p>
              </div>
              <span class="pill" data-done={task.done}>{task.done ? 'Done' : task.dueDate ?? 'No date'}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </article>

    <article class="card">
      <h2>Recent Lawn Logs</h2>
      {#if loading}
        <p>Loading lawn logs…</p>
      {:else if lawnLogs.length === 0}
        <p>No lawn logs yet. Add your first mowing or irrigation entry above.</p>
      {:else}
        <ul class="list">
          {#each lawnLogs.slice(0, 12) as log}
            <li>
              <div>
                <strong>{log.observationDate}</strong>
                <p>{log.body}</p>
              </div>
              <span class="pill">{log.tags.join(', ')}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </article>
  </section>

  <section class="card">
    <h2>Research-Backed Expansion Roadmap (One-Stop Lawn + Garden)</h2>
    <p class="lede small">Prioritized features to make this app comprehensive for turf + garden operations.</p>
    <div class="roadmap">
      {#each roadmap as item}
        <article>
          <header>
            <strong>{item.feature}</strong>
            <span class="priority">{item.priority}</span>
          </header>
          <p>{item.why}</p>
        </article>
      {/each}
    </div>
  </section>

  <section class="card">
    <h2>Trusted Sources</h2>
    <ul class="sources">
      {#each sources as src}
        <li>
          <a href={src.url} target="_blank" rel="noopener">{src.label}</a>
          <p>{src.note}</p>
        </li>
      {/each}
    </ul>
  </section>
</div>

<style>
  .page {
    display: grid;
    gap: 16px;
    padding: 18px;
  }

  .hero {
    display: grid;
    gap: 14px;
  }

  .eyebrow {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-soft);
  }

  h1 {
    font-size: 1.7rem;
    margin: 2px 0 6px;
  }

  h2 {
    font-size: 1.1rem;
    margin-bottom: 10px;
  }

  .lede {
    color: var(--text-soft);
    max-width: 80ch;
  }

  .lede.small {
    margin-bottom: 10px;
  }

  .card {
    background: var(--bg-raised);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 14px;
    box-shadow: var(--shadow-sm);
  }

  .map-shell {
    height: 360px;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    margin-bottom: 10px;
  }

  .zone-actions {
    margin-bottom: 10px;
  }

  .row-actions {
    display: flex;
    gap: 6px;
    align-self: flex-start;
  }

  .danger {
    color: var(--danger);
  }

  .grid {
    display: grid;
    gap: 16px;
  }

  .two-up {
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  }

  .hero-stats {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  }

  .hero-stats > div {
    background: var(--bg-inset);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px;
  }

  .hero-stats .k {
    display: block;
    font-size: 11px;
    color: var(--text-soft);
    margin-bottom: 4px;
  }

  .hero-stats strong {
    font-size: 1.05rem;
  }

  .form-grid {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-bottom: 10px;
  }

  .form-grid .full {
    grid-column: 1 / -1;
  }

  label {
    display: grid;
    gap: 6px;
    font-size: 12px;
    color: var(--text-soft);
  }

  .hint {
    font-size: 12px;
    color: var(--text-soft);
    margin: 4px 0 10px;
  }

  .timeline {
    list-style: none;
    display: grid;
    gap: 8px;
  }

  .timeline li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    border-bottom: 1px dashed var(--border);
    padding-bottom: 6px;
    font-size: 13px;
  }

  .timeline b {
    white-space: nowrap;
  }

  .list {
    list-style: none;
    display: grid;
    gap: 10px;
  }

  .list li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px;
    background: var(--bg-inset);
  }

  .list p {
    margin-top: 4px;
    color: var(--text-soft);
    font-size: 12px;
  }

  .pill {
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    padding: 4px 8px;
    font-size: 11px;
    white-space: nowrap;
    align-self: flex-start;
  }

  .pill[data-done='true'] {
    border-color: var(--ok);
    color: var(--ok);
  }

  .roadmap {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  }

  .roadmap article {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px;
    background: var(--bg-inset);
  }

  .roadmap header {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  .priority {
    font-size: 11px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    padding: 2px 8px;
  }

  .roadmap p {
    font-size: 12px;
    color: var(--text-soft);
  }

  .sources {
    list-style: none;
    display: grid;
    gap: 10px;
  }

  .sources li {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px;
    background: var(--bg-inset);
  }

  .sources a {
    font-weight: 700;
    color: var(--accent);
    text-decoration: none;
  }

  .sources p {
    margin-top: 4px;
    font-size: 12px;
    color: var(--text-soft);
  }

  @media (max-width: 760px) {
    .form-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
