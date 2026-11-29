<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import IconPicker from '$lib/components/IconPicker.svelte';
  import { plantStore, toast } from '$lib/stores/index.js';
  import type { SeedVendor, SeedListing, PlantTemplate, Variety } from '$lib/types.js';

  let vendors: SeedVendor[] = [];
  let listings: SeedListing[] = [];
  let plants: PlantTemplate[] = [];
  let varieties: Variety[] = [];

  let activeTab: 'catalog' | 'vendors' = 'catalog';
  let search = '';
  let filterVendor = '';
  let filterOrganic = false;
  let filterHeirloom = false;

  // Add vendor form
  let showAddVendor = false;
  let newVendor = { name: '', website: '', description: '', logoEmoji: '🏪', isPreferred: false };
  const VENDOR_ICON_OPTIONS = ['🏪', '🌱', '📦', '🛒', '🚚', '🧺', '🪴', '⚑'];

  // Add listing form
  let showAddListing = false;
  let showImportCatalog = false;
  let newListing = {
    plantTemplateId: null as number | null,
    seedVendorId: null as number | null,
    varietyId: null as number | null,
    varietyName: '',
    url: '',
    priceUsd: null as number | null,
    packetSize: '',
    isOrganic: false,
    isHeirloom: false,
    daysToMaturity: null as number | null,
    notes: '',
  };
  let referenceListingId: number | null = null;
  let importFormat: 'json' | 'csv' = 'json';
  let importPayload = '';
  let importMergeExisting = true;

  type PreparedImportRow = {
    index: number;
    payload: Partial<SeedListing> | null;
    existingId: number | null;
    status: 'ready-create' | 'ready-update' | 'invalid';
    reason: string;
    plantLabel: string;
    vendorLabel: string;
    varietyLabel: string;
    vendorName: string;
    vendorWebsite: string;
    vendorLogoEmoji: string;
    vendorPreferred: boolean;
  };

  onMount(async () => {
    [vendors, listings, varieties] = await Promise.all([
      api.seedVendors.list(),
      api.seedListings.list(),
      api.varieties.list(),
    ]);
    if ($plantStore.loaded) {
      plants = $plantStore.plants;
    } else {
      plants = await api.plants.list();
      plantStore.set({ plants, loaded: true });
    }
  });

  $: filtered = listings.filter(l => {
    if (search) {
      const q = search.toLowerCase();
      const plantName = l.plant?.name?.toLowerCase() ?? '';
      const variety = l.varietyName.toLowerCase();
      const vendorName = l.vendor?.name?.toLowerCase() ?? '';
      if (!plantName.includes(q) && !variety.includes(q) && !vendorName.includes(q)) return false;
    }
    if (filterVendor && l.seedVendorId !== parseInt(filterVendor)) return false;
    if (filterOrganic && !l.isOrganic) return false;
    if (filterHeirloom && !l.isHeirloom) return false;
    return true;
  });

  // Group listings by plant
  $: groupedByPlant = (() => {
    const map = new Map<number, { plant: SeedListing['plant']; listings: SeedListing[] }>();
    for (const l of filtered) {
      const pid = l.plantTemplateId ?? 0;
      if (!map.has(pid)) map.set(pid, { plant: l.plant, listings: [] });
      map.get(pid)!.listings.push(l);
    }
    return Array.from(map.values()).sort((a, b) =>
      (a.plant?.name ?? '').localeCompare(b.plant?.name ?? '')
    );
  })();

  async function addVendor() {
    try {
      const created = await api.seedVendors.create(newVendor as any);
      vendors = [...vendors, created];
      showAddVendor = false;
      newVendor = { name: '', website: '', description: '', logoEmoji: '🏪', isPreferred: false };
      toast('Vendor added', 'success');
    } catch (e: unknown) { toast((e as Error).message, 'error'); }
  }

  async function deleteVendor(v: SeedVendor) {
    if (!confirm(`Delete "${v.name}"? This will also delete all seed listings from this vendor.`)) return;
    await api.seedVendors.delete(v.id);
    vendors = vendors.filter(x => x.id !== v.id);
    listings = listings.filter(l => l.seedVendorId !== v.id);
    toast('Vendor deleted', 'success');
  }

  async function togglePreferred(v: SeedVendor) {
    const updated = await api.seedVendors.update(v.id, { isPreferred: !v.isPreferred } as any);
    vendors = vendors.map(x => x.id === v.id ? updated : x);
  }

  async function addListing() {
    try {
      await api.seedListings.create({
        ...newListing,
        plantTemplateId: normalizeMaybeNumber(newListing.plantTemplateId),
        seedVendorId: normalizeMaybeNumber(newListing.seedVendorId),
        varietyId: normalizeMaybeNumber(newListing.varietyId),
        priceUsd: normalizeMaybeNumber(newListing.priceUsd),
        daysToMaturity: normalizeMaybeNumber(newListing.daysToMaturity),
      } as any);
      // Refetch to get joined data
      listings = await api.seedListings.list();
      showAddListing = false;
      referenceListingId = null;
      newListing = { plantTemplateId: null, seedVendorId: null, varietyId: null, varietyName: '', url: '', priceUsd: null, packetSize: '', isOrganic: false, isHeirloom: false, daysToMaturity: null, notes: '' };
      toast('Seed listing added', 'success');
    } catch (e: unknown) { toast((e as Error).message, 'error'); }
  }

  async function deleteListing(l: SeedListing) {
    if (!confirm('Delete this seed listing?')) return;
    await api.seedListings.delete(l.id);
    listings = listings.filter(x => x.id !== l.id);
    toast('Listing deleted', 'success');
  }

  $: preferredVendors = vendors.filter(v => v.isPreferred);

  $: filteredVarieties = varieties
    .filter((v) => !newListing.plantTemplateId || v.plantTemplateId === newListing.plantTemplateId)
    .sort((a, b) => a.name.localeCompare(b.name));

  $: referenceCandidates = listings
    .filter((listing) => !newListing.plantTemplateId || listing.plantTemplateId === newListing.plantTemplateId)
    .filter((listing) => !newListing.seedVendorId || listing.seedVendorId === newListing.seedVendorId)
    .sort((a, b) => {
      const plantA = a.plant?.name ?? '';
      const plantB = b.plant?.name ?? '';
      if (plantA !== plantB) return plantA.localeCompare(plantB);
      return (a.varietyName ?? '').localeCompare(b.varietyName ?? '');
    });

  $: quickPrefillListings = referenceCandidates
    .slice()
    .sort((a, b) => {
      const aPreferred = a.vendor && preferredVendors.some((v) => v.id === a.vendor!.id) ? 1 : 0;
      const bPreferred = b.vendor && preferredVendors.some((v) => v.id === b.vendor!.id) ? 1 : 0;
      if (aPreferred !== bPreferred) return bPreferred - aPreferred;
      return (a.varietyName ?? '').localeCompare(b.varietyName ?? '');
    })
    .slice(0, 5);

  $: importPreviewRows = buildImportPreviewRows(importPayload, importFormat);
  $: importPreviewSummary = {
    total: importPreviewRows.length,
    readyCreate: importPreviewRows.filter((row) => row.status === 'ready-create').length,
    readyUpdate: importPreviewRows.filter((row) => row.status === 'ready-update').length,
    invalid: importPreviewRows.filter((row) => row.status === 'invalid').length,
  };

  function normalizeMaybeNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function formatPrice(value: number | null | undefined): string {
    return value == null ? '—' : `$${value.toFixed(2)}`;
  }

  function normalizeBool(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value !== 'string') return false;
    const v = value.trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'yes' || v === 'y';
  }

  function normalizeString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  function splitCsvLine(line: string): string[] {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }
      if (ch === ',' && !inQuotes) {
        values.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    values.push(current.trim());
    return values;
  }

  function parseCsvRows(input: string): Array<Record<string, unknown>> {
    const lines = input
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length < 2) return [];
    const headers = splitCsvLine(lines[0]);
    const rows: Array<Record<string, unknown>> = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      const row: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        row[header] = cols[index] ?? '';
      });
      rows.push(row);
    }
    return rows;
  }

  const IMPORT_KEY_ALIASES: Record<string, keyof SeedListing | 'plantSlug' | 'plantName' | 'vendorName' | 'vendorWebsite' | 'vendorLogoEmoji' | 'vendorPreferred'> = {
    planttemplateid: 'plantTemplateId',
    plantid: 'plantTemplateId',
    plantslug: 'plantSlug',
    plantname: 'plantName',
    seedvendorid: 'seedVendorId',
    vendorid: 'seedVendorId',
    vendorname: 'vendorName',
    vendorwebsite: 'vendorWebsite',
    vendorlogoemoji: 'vendorLogoEmoji',
    vendorpreferred: 'vendorPreferred',
    varietyid: 'varietyId',
    varietyname: 'varietyName',
    cultivar: 'varietyName',
    sku: 'sku',
    url: 'url',
    priceusd: 'priceUsd',
    price: 'priceUsd',
    packetsize: 'packetSize',
    isorganic: 'isOrganic',
    isheirloom: 'isHeirloom',
    daystomaturity: 'daysToMaturity',
    notes: 'notes',
  };

  function normalizeImportRow(raw: Record<string, unknown>): Record<string, unknown> {
    const normalized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      const normalizedKey = key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const canonical = IMPORT_KEY_ALIASES[normalizedKey];
      if (canonical) normalized[canonical] = value;
    }
    return normalized;
  }

  function buildImportPreviewRows(payload: string, format: 'json' | 'csv'): PreparedImportRow[] {
    const rawText = payload.trim();
    if (!rawText) return [];

    let rows: Array<Record<string, unknown>> = [];
    try {
      if (format === 'json') {
        const parsed = JSON.parse(rawText);
        if (!Array.isArray(parsed)) return [];
        rows = parsed.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object');
      } else {
        rows = parseCsvRows(rawText);
      }
    } catch {
      return [];
    }

    const plantIdBySlug = new Map(plants.map((p) => [p.slug.toLowerCase(), p.id]));
    const plantById = new Map(plants.map((p) => [p.id, p]));
    const plantIdByName = new Map(plants.map((p) => [p.name.toLowerCase(), p.id]));
    const vendorByName = new Map(vendors.map((v) => [v.name.trim().toLowerCase(), v]));
    const vendorById = new Map(vendors.map((v) => [v.id, v]));

    return rows.map((source, idx) => {
      const row = normalizeImportRow(source);

      const plantTemplateId = normalizeMaybeNumber(row.plantTemplateId)
        ?? (() => {
          const slug = normalizeString(row.plantSlug).toLowerCase();
          if (slug && plantIdBySlug.has(slug)) return plantIdBySlug.get(slug)!;
          const name = normalizeString(row.plantName).toLowerCase();
          if (name && plantIdByName.has(name)) return plantIdByName.get(name)!;
          return null;
        })();

      let seedVendorId = normalizeMaybeNumber(row.seedVendorId);
      const vendorName = normalizeString(row.vendorName);
      if (!seedVendorId && vendorName) {
        seedVendorId = vendorByName.get(vendorName.toLowerCase())?.id ?? null;
      }

      const varietyName = normalizeString(row.varietyName);
      const sku = normalizeString(row.sku);
      const payloadRow: Partial<SeedListing> = {
        plantTemplateId,
        seedVendorId,
        varietyId: normalizeMaybeNumber(row.varietyId),
        varietyName,
        sku,
        url: normalizeString(row.url),
        priceUsd: normalizeMaybeNumber(row.priceUsd),
        packetSize: normalizeString(row.packetSize),
        isOrganic: normalizeBool(row.isOrganic),
        isHeirloom: normalizeBool(row.isHeirloom),
        daysToMaturity: normalizeMaybeNumber(row.daysToMaturity),
        notes: normalizeString(row.notes),
      };

      if (!plantTemplateId) {
        return {
          index: idx + 1,
          payload: null,
          existingId: null,
          status: 'invalid',
          reason: 'Missing plant (plantTemplateId, plantSlug, or plantName).',
          plantLabel: 'Unknown plant',
          vendorLabel: vendorName || 'Unknown vendor',
          varietyLabel: varietyName || 'No variety',
          vendorName,
          vendorWebsite: normalizeString(row.vendorWebsite),
          vendorLogoEmoji: normalizeString(row.vendorLogoEmoji),
          vendorPreferred: normalizeBool(row.vendorPreferred),
        };
      }

      if (!seedVendorId && !vendorName) {
        return {
          index: idx + 1,
          payload: null,
          existingId: null,
          status: 'invalid',
          reason: 'Missing vendor (seedVendorId or vendorName).',
          plantLabel: plantById.get(plantTemplateId)?.name ?? 'Unknown plant',
          vendorLabel: 'Unknown vendor',
          varietyLabel: varietyName || 'No variety',
          vendorName,
          vendorWebsite: normalizeString(row.vendorWebsite),
          vendorLogoEmoji: normalizeString(row.vendorLogoEmoji),
          vendorPreferred: normalizeBool(row.vendorPreferred),
        };
      }

      const existing = listings.find((listing) =>
        listing.plantTemplateId === plantTemplateId
        && listing.seedVendorId === seedVendorId
        && (listing.varietyName ?? '').trim().toLowerCase() === varietyName.toLowerCase()
        && (listing.sku ?? '').trim().toLowerCase() === sku.toLowerCase(),
      ) ?? null;

      return {
        index: idx + 1,
        payload: payloadRow,
        existingId: existing?.id ?? null,
        status: existing ? 'ready-update' : 'ready-create',
        reason: existing ? 'Will update existing listing.' : 'Will create new listing.',
        plantLabel: plantById.get(plantTemplateId)?.name ?? `Plant #${plantTemplateId}`,
        vendorLabel: seedVendorId ? (vendorById.get(seedVendorId)?.name ?? `Vendor #${seedVendorId}`) : vendorName,
        varietyLabel: varietyName || 'No variety',
        vendorName,
        vendorWebsite: normalizeString(row.vendorWebsite),
        vendorLogoEmoji: normalizeString(row.vendorLogoEmoji),
        vendorPreferred: normalizeBool(row.vendorPreferred),
      };
    });
  }

  function selectVarietyForPrefill(value: unknown) {
    const varietyId = normalizeMaybeNumber(value);
    newListing.varietyId = varietyId;
    if (!varietyId) return;

    const variety = varieties.find((v) => v.id === varietyId);
    if (!variety) return;

    if (!newListing.varietyName.trim()) {
      newListing.varietyName = variety.name;
    }

    if (newListing.daysToMaturity === null) {
      if (typeof variety.daysToMaturityMin === 'number' && typeof variety.daysToMaturityMax === 'number') {
        newListing.daysToMaturity = Math.round((variety.daysToMaturityMin + variety.daysToMaturityMax) / 2);
      } else if (typeof variety.daysToMaturityMin === 'number') {
        newListing.daysToMaturity = variety.daysToMaturityMin;
      } else if (typeof variety.daysToMaturityMax === 'number') {
        newListing.daysToMaturity = variety.daysToMaturityMax;
      }
    }
  }

  function applyReferenceListing() {
    const referenceId = normalizeMaybeNumber(referenceListingId);
    const selected = referenceCandidates.find((listing) => listing.id === referenceId);
    if (!selected) return;

    if (!newListing.plantTemplateId && selected.plantTemplateId) newListing.plantTemplateId = selected.plantTemplateId;
    if (!newListing.seedVendorId && selected.seedVendorId) newListing.seedVendorId = selected.seedVendorId;
    if (!newListing.varietyId && selected.varietyId) newListing.varietyId = selected.varietyId;
    if (!newListing.varietyName.trim()) newListing.varietyName = selected.varietyName ?? '';
    if (!newListing.url.trim()) newListing.url = selected.url ?? '';
    if (newListing.priceUsd === null && selected.priceUsd !== null) newListing.priceUsd = selected.priceUsd;
    if (!newListing.packetSize.trim()) newListing.packetSize = selected.packetSize ?? '';
    if (newListing.daysToMaturity === null && selected.daysToMaturity !== null) newListing.daysToMaturity = selected.daysToMaturity;
    if (!newListing.notes.trim()) newListing.notes = selected.notes ?? '';
    if (!newListing.isOrganic) newListing.isOrganic = selected.isOrganic;
    if (!newListing.isHeirloom) newListing.isHeirloom = selected.isHeirloom;

    toast('Prefilled from catalog reference', 'success');
  }

  function applyQuickPreset(listing: SeedListing) {
    newListing = {
      ...newListing,
      plantTemplateId: listing.plantTemplateId,
      seedVendorId: listing.seedVendorId,
      varietyId: listing.varietyId ?? null,
      varietyName: listing.varietyName,
      url: listing.url,
      priceUsd: listing.priceUsd,
      packetSize: listing.packetSize,
      isOrganic: listing.isOrganic,
      isHeirloom: listing.isHeirloom,
      daysToMaturity: listing.daysToMaturity,
      notes: listing.notes,
    };
    toast('Applied quick preset', 'success');
  }

  async function importSeedCatalog() {
    const prepared = importPreviewRows;
    if (prepared.length === 0) {
      toast(`Import payload must be valid ${importFormat.toUpperCase()} with at least one row`, 'error');
      return;
    }

    if (!prepared.some((row) => row.status !== 'invalid')) {
      toast('No importable rows found. Fix invalid rows first.', 'error');
      return;
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let errors = 0;
    const vendorByName = new Map(vendors.map((v) => [v.name.trim().toLowerCase(), v]));

    for (const row of prepared) {
      if (row.status === 'invalid' || !row.payload) {
        errors++;
        continue;
      }

      const payload = { ...row.payload };
      const vendorName = row.vendorName;
      let seedVendorId = normalizeMaybeNumber(payload.seedVendorId);

      if (!seedVendorId && vendorName) {
        const vendorKey = vendorName.trim().toLowerCase();
        const existingVendor = vendorByName.get(vendorKey);
        if (existingVendor) {
          seedVendorId = existingVendor.id;
        } else {
          try {
            const createdVendor = await api.seedVendors.create({
              name: vendorName,
              website: row.vendorWebsite,
              logoEmoji: row.vendorLogoEmoji || '🏪',
              isPreferred: row.vendorPreferred,
            });
            vendors = [...vendors, createdVendor];
            vendorByName.set(vendorKey, createdVendor);
            seedVendorId = createdVendor.id;
          } catch {
            errors++;
            continue;
          }
        }
      }

      if (!seedVendorId) {
        errors++;
        continue;
      }

      payload.seedVendorId = seedVendorId;

      try {
        if (row.existingId && importMergeExisting) {
          await api.seedListings.update(row.existingId, payload);
          updated++;
        } else if (row.existingId) {
          skipped++;
        } else {
          await api.seedListings.create(payload);
          created++;
        }
      } catch {
        errors++;
      }

      if (row.index % 25 === 0) {
        // Keep long imports responsive in the browser event loop.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    listings = await api.seedListings.list();
    showImportCatalog = false;
    importPayload = '';
    toast(`Import complete. Created ${created}, updated ${updated}, skipped ${skipped}, errors ${errors}.`, errors > 0 ? 'info' : 'success');
  }
</script>

<div class="page-header">
  <h1>Seed Catalog</h1>
  <div style="display:flex;gap:8px">
    <button class="btn btn-primary" on:click={() => { showAddListing = !showAddListing; showAddVendor = false; }}>+ Add seed</button>
    <button class="btn btn-ghost" on:click={() => { showAddVendor = !showAddVendor; showAddListing = false; }}>+ Add vendor</button>
    <button class="btn btn-ghost" on:click={() => { showImportCatalog = !showImportCatalog; showAddListing = false; showAddVendor = false; }}>Import catalog</button>
  </div>
</div>

{#if showImportCatalog}
  <div class="add-form card" style="margin:0 20px 12px">
    <h3 style="font-size:14px;margin-bottom:10px">Import Seed Catalog</h3>
    <p style="margin:0 0 10px 0;color:var(--text-soft);font-size:12.5px">
      Paste JSON array or CSV rows. Supported keys include plantTemplateId or plantSlug/plantName, seedVendorId or vendorName, varietyName, sku, url, priceUsd, packetSize, isOrganic, isHeirloom, daysToMaturity, notes.
    </p>
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
      <span class="label">Format</span>
      <button class="filter-chip" class:is-active={importFormat === 'json'} on:click={() => importFormat = 'json'}>JSON</button>
      <button class="filter-chip" class:is-active={importFormat === 'csv'} on:click={() => importFormat = 'csv'}>CSV</button>
    </div>
    <textarea
      bind:value={importPayload}
      rows="8"
      style="width:100%;font-family:var(--font-mono, monospace);font-size:12px"
      placeholder={importFormat === 'json'
        ? '[{"plantSlug":"tomato","vendorName":"Johnnys","varietyName":"Brandywine","packetSize":"25 seeds","daysToMaturity":80}]'
        : 'plantSlug,vendorName,varietyName,packetSize,daysToMaturity\ntomato,Johnnys,Brandywine,25 seeds,80'}
    ></textarea>
    {#if importPreviewRows.length > 0}
      <div class="import-preview">
        <div class="import-preview-stats">
          <span class="badge">Rows {importPreviewSummary.total}</span>
          <span class="badge" style="color:var(--leaf)">Create {importPreviewSummary.readyCreate}</span>
          <span class="badge" style="color:#8a6f2d">Update {importPreviewSummary.readyUpdate}</span>
          <span class="badge" style="color:var(--danger)">Invalid {importPreviewSummary.invalid}</span>
        </div>
        <div class="import-preview-table">
          {#each importPreviewRows.slice(0, 6) as row}
            <div class="import-preview-row" class:is-invalid={row.status === 'invalid'}>
              <span class="preview-index">#{row.index}</span>
              <span>{row.plantLabel}</span>
              <span>{row.vendorLabel}</span>
              <span>{row.varietyLabel}</span>
              <span class="text-soft">{row.reason}</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
    <div style="display:flex;gap:12px;align-items:center;margin-top:10px;flex-wrap:wrap">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={importMergeExisting}/> Merge matching listings (plant + vendor + variety + SKU)
      </label>
      <span style="flex:1"></span>
      <button class="btn btn-primary" on:click={importSeedCatalog} disabled={!importPayload.trim()}>Run import</button>
      <button class="btn btn-ghost" on:click={() => showImportCatalog = false}>Cancel</button>
    </div>
  </div>
{/if}

<!-- Add vendor form -->
{#if showAddVendor}
  <div class="add-form card" style="margin:0 20px 12px">
    <h3 style="font-size:14px;margin-bottom:10px">New Seed Vendor</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:end">
      <div style="grid-column:1/3">
        <IconPicker bind:value={newVendor.logoEmoji} label="Vendor icon" options={VENDOR_ICON_OPTIONS} helpText="Pick a recognizable logo/icon for this vendor." />
      </div>
      <div><span class="label">Name *</span><input bind:value={newVendor.name} placeholder="Johnny's Selected Seeds"/></div>
      <div><span class="label">Website</span><input bind:value={newVendor.website} placeholder="https://www.johnnyseeds.com"/></div>
    </div>
    <div style="margin-top:8px"><span class="label">Description</span><input bind:value={newVendor.description} style="width:100%" placeholder="Organic seed company based in Maine"/></div>
    <div style="display:flex;gap:8px;margin-top:10px;align-items:center">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={newVendor.isPreferred}/> Preferred vendor
      </label>
      <span style="flex:1"></span>
      <button class="btn btn-primary" on:click={addVendor} disabled={!newVendor.name}>Add vendor</button>
      <button class="btn btn-ghost" on:click={() => showAddVendor = false}>Cancel</button>
    </div>
  </div>
{/if}

<!-- Add listing form -->
{#if showAddListing}
  <div class="add-form card" style="margin:0 20px 12px">
    <h3 style="font-size:14px;margin-bottom:10px">New Seed Listing</h3>
    {#if quickPrefillListings.length > 0}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        {#each quickPrefillListings as listing}
          <button class="btn btn-ghost btn-sm" on:click={() => applyQuickPreset(listing)}>
            Use {listing.vendor?.name ?? 'Vendor'} · {listing.varietyName || 'Unspecified'}
          </button>
        {/each}
      </div>
    {/if}
    <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end;margin-bottom:8px">
      <div>
        <span class="label">Prefill from existing listing</span>
        <select bind:value={referenceListingId}>
          <option value={null}>Select existing listing...</option>
          {#each referenceCandidates as candidate}
            <option value={candidate.id}>
              {candidate.plant?.name ?? 'Plant'} · {candidate.vendor?.name ?? 'Vendor'} · {candidate.varietyName || 'Unspecified variety'}
            </option>
          {/each}
        </select>
      </div>
      <button class="btn btn-ghost btn-sm" on:click={applyReferenceListing} disabled={!referenceListingId}>Apply prefill</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;align-items:end">
      <div><span class="label">Plant *</span>
        <select bind:value={newListing.plantTemplateId}>
          <option value={null}>Select plant...</option>
          {#each plants as p}<option value={p.id}>{p.emoji} {p.name}</option>{/each}
        </select>
      </div>
      <div><span class="label">Vendor *</span>
        <select bind:value={newListing.seedVendorId}>
          <option value={null}>Select vendor...</option>
          {#each vendors as v}<option value={v.id}>{v.logoEmoji} {v.name}</option>{/each}
        </select>
      </div>
      <div><span class="label">Variety / Cultivar</span><input bind:value={newListing.varietyName} placeholder="e.g. Brandywine, Sugar Baby"/></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;align-items:end">
      <div><span class="label">Link to variety record</span>
        <select bind:value={newListing.varietyId} on:change={(e) => selectVarietyForPrefill((e.target as HTMLSelectElement).value)}>
          <option value={null}>Optional variety link...</option>
          {#each filteredVarieties as variety}
            <option value={variety.id}>{variety.name}</option>
          {/each}
        </select>
      </div>
      <div><span class="label">Days to maturity</span><input type="number" bind:value={newListing.daysToMaturity} placeholder="e.g. 75"/></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 100px 120px;gap:8px;margin-top:8px;align-items:end">
      <div><span class="label">URL</span><input bind:value={newListing.url} placeholder="https://..."/></div>
      <div><span class="label">Price ($)</span><input type="number" step="0.01" bind:value={newListing.priceUsd} placeholder="3.99"/></div>
      <div><span class="label">Packet size</span><input bind:value={newListing.packetSize} placeholder="50 seeds"/></div>
    </div>
    <div style="display:flex;gap:14px;margin-top:8px;align-items:center;flex-wrap:wrap">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={newListing.isOrganic}/> Organic
      </label>
      <label style="display:flex;align-items:center;gap:6px;font-size:13px">
        <input type="checkbox" bind:checked={newListing.isHeirloom}/> Heirloom
      </label>
      <span style="flex:1"></span>
      <button class="btn btn-primary" on:click={addListing} disabled={!newListing.plantTemplateId || !newListing.seedVendorId}>Add listing</button>
      <button class="btn btn-ghost" on:click={() => showAddListing = false}>Cancel</button>
    </div>
  </div>
{/if}

<div class="page-body" style="display:flex;flex-direction:column;gap:12px">
  <!-- Tab switcher -->
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    <button class="filter-chip" class:is-active={activeTab==='catalog'} on:click={() => activeTab='catalog'}>Seed Catalog</button>
    <button class="filter-chip" class:is-active={activeTab==='vendors'} on:click={() => activeTab='vendors'}>Vendors ({vendors.length})</button>

    {#if activeTab === 'catalog'}
      <span style="width:1px;height:20px;background:var(--border);margin:0 4px"></span>
      <input bind:value={search} placeholder="Search plants, varieties, vendors..." style="flex:1;max-width:300px"/>
      <select bind:value={filterVendor}>
        <option value="">All vendors</option>
        {#each vendors as v}<option value={v.id}>{v.logoEmoji} {v.name}</option>{/each}
      </select>
      <label class="filter-check"><input type="checkbox" bind:checked={filterOrganic}/> Organic</label>
      <label class="filter-check"><input type="checkbox" bind:checked={filterHeirloom}/> Heirloom</label>
      <span class="text-soft" style="font-size:12px">{filtered.length} listings</span>
    {/if}
  </div>

  <!-- Catalog view -->
  {#if activeTab === 'catalog'}
    {#if filtered.length === 0}
      <div class="empty-state card">
        <h3>No seed listings yet</h3>
        <p>Add your preferred seed vendors first, then create listings to track which seeds to buy for each plant in your garden.</p>
      </div>
    {:else}
      <div class="seed-groups">
        {#each groupedByPlant as group}
          <div class="plant-seed-group card">
            <div class="seed-group-header">
              {#if group.plant}
                <span class="seed-plant-emoji">{group.plant.emoji}</span>
                <div>
                  <strong>{group.plant.name}</strong>
                  <span class="badge" style="margin-left:6px">{group.plant.category}</span>
                </div>
              {:else}
                <span>Unknown plant</span>
              {/if}
              <span class="text-soft" style="margin-left:auto;font-size:12px">{group.listings.length} source{group.listings.length !== 1 ? 's' : ''}</span>
            </div>
            {#each group.listings as listing}
              <div class="seed-listing-row">
                <div class="listing-vendor">
                  <span class="vendor-emoji">{listing.vendor?.logoEmoji ?? '🏪'}</span>
                  <span class="vendor-name">{listing.vendor?.name ?? 'Unknown'}</span>
                </div>
                <div class="listing-detail">
                  {#if listing.varietyName}
                    <strong class="variety-name">{listing.varietyName}</strong>
                  {/if}
                  <div class="listing-tags">
                    {#if listing.isOrganic}<span class="badge organic">Organic</span>{/if}
                    {#if listing.isHeirloom}<span class="badge heirloom">Heirloom</span>{/if}
                    {#if listing.packetSize}<span class="badge">{listing.packetSize}</span>{/if}
                    {#if listing.daysToMaturity}<span class="badge">{listing.daysToMaturity}d</span>{/if}
                  </div>
                </div>
                <div class="listing-actions">
                  {#if listing.priceUsd != null}
                    <span class="listing-price">{formatPrice(listing.priceUsd)}</span>
                  {/if}
                  {#if listing.url}
                    <a href={listing.url} target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Visit</a>
                  {/if}
                  <button class="delete-btn" on:click={() => deleteListing(listing)} title="Delete listing">×</button>
                </div>
              </div>
            {/each}
          </div>
        {/each}
      </div>
    {/if}

  <!-- Vendors view -->
  {:else}
    {#if vendors.length === 0}
      <div class="empty-state card">
        <h3>No seed vendors yet</h3>
        <p>Add your favorite seed companies to start building your seed catalog. Mark vendors as preferred to see them highlighted.</p>
      </div>
    {:else}
      {#if preferredVendors.length > 0}
        <div class="preferred-banner">
          <span class="label">Preferred vendors</span>
          <div class="preferred-list">
            {#each preferredVendors as v}
              <span class="preferred-chip">{v.logoEmoji} {v.name}</span>
            {/each}
          </div>
        </div>
      {/if}
      <div class="vendor-grid">
        {#each vendors as vendor}
          <div class="vendor-card card" class:is-preferred={vendor.isPreferred}>
            <div class="vendor-card-header">
              <span class="vendor-card-emoji">{vendor.logoEmoji}</span>
              <div style="flex:1;min-width:0">
                <strong>{vendor.name}</strong>
                {#if vendor.isPreferred}<span class="badge preferred-badge">Preferred</span>{/if}
                {#if vendor.website}
                  <a href={vendor.website} target="_blank" rel="noopener" class="vendor-url">{vendor.website.replace(/^https?:\/\/(www\.)?/, '')}</a>
                {/if}
              </div>
            </div>
            {#if vendor.description}
              <p class="vendor-desc">{vendor.description}</p>
            {/if}
            <div class="vendor-card-actions">
              <button class="btn btn-ghost btn-sm" on:click={() => togglePreferred(vendor)}>
                {vendor.isPreferred ? '★ Preferred' : '☆ Set preferred'}
              </button>
              <button class="delete-btn" on:click={() => deleteVendor(vendor)} title="Delete vendor">×</button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .filter-chip { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:600;border:1px solid var(--border-strong);background:var(--bg-raised);color:var(--text);cursor:pointer;transition:all var(--transition);box-shadow:var(--shadow-xs); }
  .filter-chip:hover { background:var(--paper);box-shadow:var(--shadow-sm); }
  .filter-chip.is-active { background:var(--accent);color:#fff;border-color:transparent;box-shadow:var(--shadow-sm); }

  .filter-check { display:flex;align-items:center;gap:5px;font-size:12px;font-weight:500;cursor:pointer; }
  .text-soft { color:var(--text-soft); }

  .empty-state { padding:48px 32px;text-align:center; }
  .empty-state h3 { margin-bottom:10px;font-size:18px; }
  .empty-state p { color:var(--text-soft);font-size:13.5px;max-width:480px;margin:0 auto;line-height:1.6; }

  /* Seed catalog */
  .seed-groups { display:flex;flex-direction:column;gap:12px; }
  .plant-seed-group { padding:0;overflow:hidden; }
  .plant-seed-group:hover { box-shadow:var(--shadow-md);border-color:var(--border-strong); }
  .seed-group-header { display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--border);background:rgba(157,181,163,0.08); }
  .seed-plant-emoji { font-size:28px; }
  .seed-group-header strong { font-size:14px; }

  .seed-listing-row { display:flex;align-items:center;gap:14px;padding:11px 18px;border-bottom:1px solid var(--border);transition:all var(--transition); }
  .seed-listing-row:last-child { border-bottom:none; }
  .seed-listing-row:hover { background:rgba(157,181,163,0.1); }

  .listing-vendor { display:flex;align-items:center;gap:8px;flex:0 0 160px; }
  .vendor-emoji { font-size:18px; }
  .vendor-name { font-size:12.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }

  .listing-detail { flex:1;min-width:0; }
  .variety-name { display:block;font-size:13.5px;font-weight:600;margin-bottom:4px; }
  .listing-tags { display:flex;gap:4px;flex-wrap:wrap; }
  .badge.organic { background:rgba(74,124,50,0.1);color:var(--leaf);border:1px solid rgba(74,124,50,0.2); }
  .badge.heirloom { background:rgba(158,107,175,0.1);color:#9E6BAF;border:1px solid rgba(158,107,175,0.2); }

  .listing-actions { display:flex;align-items:center;gap:8px;flex-shrink:0; }
  .listing-price { font-size:14px;font-weight:700;color:var(--accent);white-space:nowrap; }

  .delete-btn { background:none;border:none;cursor:pointer;color:var(--text-soft);font-size:18px;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:all var(--transition);flex-shrink:0; }
  .delete-btn:hover { background:var(--danger);color:#fff; }

  /* Vendors */
  .preferred-banner { padding:12px 16px;background:var(--bg-raised);border-radius:var(--r3);box-shadow:var(--shadow-xs);border:1px solid var(--border); }
  .preferred-list { display:flex;gap:8px;flex-wrap:wrap;margin-top:6px; }
  .preferred-chip { padding:5px 14px;border-radius:20px;font-size:12px;font-weight:600;background:rgba(74,124,50,0.08);color:var(--leaf);border:1px solid rgba(74,124,50,0.2); }

  .vendor-grid { display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px; }
  .vendor-card { padding:18px;transition:box-shadow var(--transition); }
  .vendor-card:hover { box-shadow:var(--shadow-md); }
  .vendor-card.is-preferred { border-left:3px solid var(--leaf); }
  .vendor-card-header { display:flex;align-items:flex-start;gap:12px;margin-bottom:8px; }
  .vendor-card-emoji { font-size:32px;flex-shrink:0; }
  .vendor-card-header strong { display:block;font-size:14px; }
  .preferred-badge { background:rgba(74,124,50,0.1);color:var(--leaf);border:1px solid rgba(74,124,50,0.2); }
  .vendor-url { display:block;font-size:11.5px;color:var(--accent);text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px; }
  .vendor-url:hover { text-decoration:underline; }
  .vendor-desc { font-size:12.5px;color:var(--text-soft);line-height:1.55;margin-bottom:10px; }
  .vendor-card-actions { display:flex;align-items:center;gap:8px;padding-top:10px;border-top:1px solid var(--border); }

  .import-preview { margin-top:8px;border:1px solid var(--border);border-radius:12px;padding:10px;background:var(--bg-raised); }
  .import-preview-stats { display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px; }
  .import-preview-table { display:grid;gap:4px; }
  .import-preview-row { display:grid;grid-template-columns:52px 1.2fr 1fr 1fr 1.4fr;gap:8px;font-size:12px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,0.5); }
  .import-preview-row.is-invalid { border:1px solid color-mix(in srgb, var(--danger) 40%, transparent); }
  .preview-index { font-weight:700;color:var(--text-soft); }
</style>
