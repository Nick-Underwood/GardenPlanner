<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import SatelliteView from '$lib/components/SatelliteView.svelte';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import { api } from '$lib/api.js';
  import { settingsStore, gardenStore, toast } from '$lib/stores/index.js';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';
  import { toUiState } from '$lib/uiState.js';
  import { downloadExport, parseImportFile, importExport, validateExport, type ImportDiff } from '$lib/export.js';
  import type { Garden } from '$lib/types.js';

  let gardens: Garden[] = [];
  let gardensLoading = false;
  let gardensError = '';
  let editGarden: Garden | null = null;
  let showNewGardenForm = false;

  let newGarden = {
    name: '',
    locationName: '',
    lat: null as number | null,
    lng: null as number | null,
    usdaZone: 6,
    lastFrostDate: '',
    firstFrostDate: '',
    gridRows: 12,
    gridCols: 16,
    timezone: 'America/Chicago',
    notes: '',
  };

  let newGardenAddress = '';
  let geocoding = false;
  let geocodeError = '';
  let newGardenMatches: NominatimResult[] = [];
  let newGardenMatchesOpen = false;
  let newGardenActiveMatchIndex = -1;
  let editGardenAddress = '';
  let editGardenMatches: NominatimResult[] = [];
  let editGardenMatchesOpen = false;
  let editGardenActiveMatchIndex = -1;

  let showRefineMapModal = false;
  let refineTarget: 'new' | 'edit' | null = null;
  let refineLat: number | null = null;
  let refineLng: number | null = null;
  let refinePickedLat: number | null = null;
  let refinePickedLng: number | null = null;

  let newGardenLookupTimer: ReturnType<typeof setTimeout> | null = null;
  let editGardenLookupTimer: ReturnType<typeof setTimeout> | null = null;
  let newGardenLookupController: AbortController | null = null;
  let editGardenLookupController: AbortController | null = null;

  let newGardenLookupRequestId = 0;
  let editGardenLookupRequestId = 0;

  const geocodeDebounceMs = 300;
  const geocodeMinChars = 3;

  type NominatimResult = {
    lat: string;
    lon: string;
    display_name: string;
    importance?: number;
    type?: string;
    class?: string;
    address?: Record<string, string>;
  };

  function normalizeAddressText(value: string) {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function scoreGeocodeResult(query: string, result: NominatimResult) {
    const normalizedQuery = normalizeAddressText(query);
    const normalizedDisplay = normalizeAddressText(result.display_name ?? '');
    const queryTokens = normalizedQuery.split(' ').filter(Boolean);
    const displayTokens = new Set(normalizedDisplay.split(' ').filter(Boolean));

    const tokenHits = queryTokens.reduce((count, token) => count + (displayTokens.has(token) ? 1 : 0), 0);
    const tokenCoverage = queryTokens.length ? tokenHits / queryTokens.length : 0;

    let score = (result.importance ?? 0) * 25 + tokenCoverage * 60;

    if (normalizedDisplay.includes(normalizedQuery)) score += 25;

    const addr = result.address ?? {};
    if (addr.house_number && addr.road) score += 14;
    if (addr.postcode && queryTokens.includes(normalizeAddressText(addr.postcode))) score += 8;

    const resultType = `${result.class ?? ''}:${result.type ?? ''}`.toLowerCase();
    if (/(building|house|residential|address)/.test(resultType)) score += 10;
    if (/(city|town|village|county|state|country|administrative)/.test(resultType)) score -= 10;

    return score;
  }

  function pickBestGeocodeResult(query: string, results: NominatimResult[]) {
    return [...results]
      .sort((a, b) => scoreGeocodeResult(query, b) - scoreGeocodeResult(query, a))[0] ?? null;
  }

  function toConfidenceLabel(query: string, result: NominatimResult) {
    const score = scoreGeocodeResult(query, result);
    if (score >= 72) return 'Strong';
    if (score >= 52) return 'Good';
    return 'Broad';
  }

  function toResultTypeLabel(result: NominatimResult) {
    const value = result.type || result.class || 'place';
    return value.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  }

  type HighlightPart = { text: string; match: boolean };

  function strongestQueryToken(query: string) {
    const tokens = normalizeAddressText(query).split(' ').filter((token) => token.length >= 3);
    if (tokens.length === 0) return '';
    return tokens.sort((a, b) => b.length - a.length)[0];
  }

  function highlightTextParts(text: string, query: string): HighlightPart[] {
    const token = strongestQueryToken(query);
    if (!token) return [{ text, match: false }];

    const lower = text.toLowerCase();
    const tokenLower = token.toLowerCase();
    const parts: HighlightPart[] = [];
    let cursor = 0;

    while (cursor < text.length) {
      const found = lower.indexOf(tokenLower, cursor);
      if (found === -1) {
        parts.push({ text: text.slice(cursor), match: false });
        break;
      }
      if (found > cursor) {
        parts.push({ text: text.slice(cursor, found), match: false });
      }
      parts.push({ text: text.slice(found, found + token.length), match: true });
      cursor = found + token.length;
    }

    return parts.length > 0 ? parts : [{ text, match: false }];
  }

  function setTargetLocationFromResult(target: typeof newGarden | Garden, result: NominatimResult, source: 'new' | 'edit') {
    target.lat = parseFloat(result.lat);
    target.lng = parseFloat(result.lon);

    const a = result.address ?? {};
    const suggestedLocation = [
      a.house_number,
      a.road,
      a.city || a.town || a.village,
      a.state,
    ].filter(Boolean).join(', ');

    target.locationName = suggestedLocation || result.display_name.split(',').slice(0, 3).join(', ');

    if (source === 'new') {
      newGarden = { ...newGarden };
      newGardenAddress = result.display_name;
      newGardenMatches = [];
      newGardenMatchesOpen = false;
      newGardenActiveMatchIndex = -1;
    } else {
      editGarden = { ...(editGarden as Garden) };
      editGardenAddress = result.display_name;
      editGardenMatches = [];
      editGardenMatchesOpen = false;
      editGardenActiveMatchIndex = -1;
    }
  }

  async function fetchAddressCandidates(address: string, signal?: AbortSignal) {
    const params = new URLSearchParams({
      q: address,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '8',
    });
    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'en' }, signal });
    const data = (await res.json()) as NominatimResult[];
    if (!Array.isArray(data)) return [];
    return data;
  }

  function clearAddressMatches(source: 'new' | 'edit') {
    if (source === 'new') {
      newGardenMatches = [];
      newGardenMatchesOpen = false;
      newGardenActiveMatchIndex = -1;
      if (newGardenLookupController) {
        newGardenLookupController.abort();
        newGardenLookupController = null;
      }
      if (newGardenLookupTimer) {
        clearTimeout(newGardenLookupTimer);
        newGardenLookupTimer = null;
      }
      return;
    }

    editGardenMatches = [];
    editGardenMatchesOpen = false;
    editGardenActiveMatchIndex = -1;
    if (editGardenLookupController) {
      editGardenLookupController.abort();
      editGardenLookupController = null;
    }
    if (editGardenLookupTimer) {
      clearTimeout(editGardenLookupTimer);
      editGardenLookupTimer = null;
    }
  }

  async function fetchAddressMatches(address: string, source: 'new' | 'edit') {
    const query = address.trim();
    if (query.length < geocodeMinChars) {
      clearAddressMatches(source);
      return;
    }

    if (source === 'new') {
      if (newGardenLookupController) newGardenLookupController.abort();
      const requestId = ++newGardenLookupRequestId;
      const controller = new AbortController();
      newGardenLookupController = controller;
      try {
        const data = await fetchAddressCandidates(query, controller.signal);
        if (requestId !== newGardenLookupRequestId) return;
        newGardenMatches = data
          .sort((a, b) => scoreGeocodeResult(query, b) - scoreGeocodeResult(query, a))
          .slice(0, 5);
        newGardenMatchesOpen = newGardenMatches.length > 0;
        newGardenActiveMatchIndex = newGardenMatches.length > 0 ? 0 : -1;
      } catch (error: unknown) {
        if ((error as Error).name !== 'AbortError') {
          newGardenMatches = [];
          newGardenMatchesOpen = false;
          newGardenActiveMatchIndex = -1;
        }
      }
      return;
    }

    if (editGardenLookupController) editGardenLookupController.abort();
    const requestId = ++editGardenLookupRequestId;
    const controller = new AbortController();
    editGardenLookupController = controller;
    try {
      const data = await fetchAddressCandidates(query, controller.signal);
      if (requestId !== editGardenLookupRequestId) return;
      editGardenMatches = data
        .sort((a, b) => scoreGeocodeResult(query, b) - scoreGeocodeResult(query, a))
        .slice(0, 5);
      editGardenMatchesOpen = editGardenMatches.length > 0;
      editGardenActiveMatchIndex = editGardenMatches.length > 0 ? 0 : -1;
    } catch (error: unknown) {
      if ((error as Error).name !== 'AbortError') {
        editGardenMatches = [];
        editGardenMatchesOpen = false;
        editGardenActiveMatchIndex = -1;
      }
    }
  }

  function scheduleAddressMatches(address: string, source: 'new' | 'edit') {
    if (source === 'new') {
      if (newGardenLookupTimer) clearTimeout(newGardenLookupTimer);
      newGardenLookupTimer = setTimeout(() => {
        void fetchAddressMatches(address, 'new');
      }, geocodeDebounceMs);
      return;
    }

    if (editGardenLookupTimer) clearTimeout(editGardenLookupTimer);
    editGardenLookupTimer = setTimeout(() => {
      void fetchAddressMatches(address, 'edit');
    }, geocodeDebounceMs);
  }

  function applyAddressMatch(result: NominatimResult, target: typeof newGarden | Garden, source: 'new' | 'edit') {
    geocodeError = '';
    setTargetLocationFromResult(target, result, source);
    toast(`Located: ${result.display_name.split(',').slice(0,3).join(',')}`, 'success');
  }

  function openRefineMap(target: 'new' | 'edit') {
    refineTarget = target;
    if (target === 'new') {
      refineLat = newGarden.lat;
      refineLng = newGarden.lng;
    } else {
      refineLat = editGarden?.lat ?? null;
      refineLng = editGarden?.lng ?? null;
    }

    refinePickedLat = refineLat;
    refinePickedLng = refineLng;
    showRefineMapModal = true;
  }

  function closeRefineMap() {
    showRefineMapModal = false;
    refineTarget = null;
  }

  function onRefineLocationPicked(event: CustomEvent<{ lat: number; lng: number }>) {
    refinePickedLat = event.detail.lat;
    refinePickedLng = event.detail.lng;
  }

  function applyRefinedLocation() {
    if (refinePickedLat == null || refinePickedLng == null || !refineTarget) return;

    if (refineTarget === 'new') {
      newGarden.lat = refinePickedLat;
      newGarden.lng = refinePickedLng;
      newGarden = { ...newGarden };
    } else if (editGarden) {
      editGarden.lat = refinePickedLat;
      editGarden.lng = refinePickedLng;
      editGarden = { ...editGarden };
    }

    toast(`Refined location saved: ${refinePickedLat.toFixed(5)}, ${refinePickedLng.toFixed(5)}`, 'success');
    closeRefineMap();
  }

  function toggleEditGarden(garden: Garden) {
    if (editGarden?.id === garden.id) {
      editGarden = null;
      editGardenAddress = '';
      clearAddressMatches('edit');
      return;
    }

    editGarden = { ...garden };
    editGardenAddress = garden.locationName ?? '';
    clearAddressMatches('edit');
  }

  function moveActiveAddressMatch(source: 'new' | 'edit', delta: 1 | -1) {
    const matches = source === 'new' ? newGardenMatches : editGardenMatches;
    if (matches.length === 0) return;

    if (source === 'new') {
      const start = newGardenActiveMatchIndex < 0 ? 0 : newGardenActiveMatchIndex;
      newGardenActiveMatchIndex = (start + delta + matches.length) % matches.length;
      return;
    }

    const start = editGardenActiveMatchIndex < 0 ? 0 : editGardenActiveMatchIndex;
    editGardenActiveMatchIndex = (start + delta + matches.length) % matches.length;
  }

  function applyActiveAddressMatch(source: 'new' | 'edit') {
    if (source === 'new') {
      if (!newGardenMatchesOpen || newGardenMatches.length === 0) return false;
      const index = newGardenActiveMatchIndex >= 0 ? newGardenActiveMatchIndex : 0;
      const result = newGardenMatches[index];
      if (!result) return false;
      applyAddressMatch(result, newGarden, 'new');
      return true;
    }

    if (!editGardenMatchesOpen || editGardenMatches.length === 0 || !editGarden) return false;
    const index = editGardenActiveMatchIndex >= 0 ? editGardenActiveMatchIndex : 0;
    const result = editGardenMatches[index];
    if (!result) return false;
    applyAddressMatch(result, editGarden, 'edit');
    return true;
  }

  function handleAddressInputKeydown(event: KeyboardEvent, source: 'new' | 'edit') {
    const isOpen = source === 'new' ? newGardenMatchesOpen : editGardenMatchesOpen;
    const hasMatches = source === 'new' ? newGardenMatches.length > 0 : editGardenMatches.length > 0;

    if (event.key === 'ArrowDown' && isOpen && hasMatches) {
      event.preventDefault();
      moveActiveAddressMatch(source, 1);
      return;
    }

    if (event.key === 'ArrowUp' && isOpen && hasMatches) {
      event.preventDefault();
      moveActiveAddressMatch(source, -1);
      return;
    }

    if (event.key === 'Escape') {
      if (source === 'new') {
        newGardenMatchesOpen = false;
      } else {
        editGardenMatchesOpen = false;
      }
      return;
    }

    if (event.key === 'Enter') {
      if (isOpen && hasMatches && applyActiveAddressMatch(source)) {
        event.preventDefault();
        return;
      }

      const address = source === 'new' ? newGardenAddress : editGardenAddress;
      if (!address.trim()) return;
      event.preventDefault();
      void geocodeAddress(address, source === 'new' ? newGarden : (editGarden as Garden), source);
    }
  }

  async function geocodeAddress(address: string, target: typeof newGarden | Garden, source: 'new' | 'edit') {
    if (!address.trim()) return;
    geocoding = true;
    geocodeError = '';
    try {
      const data = await fetchAddressCandidates(address);
      if (!Array.isArray(data) || data.length === 0) { geocodeError = 'Address not found'; return; }

      const r = pickBestGeocodeResult(address, data);
      if (!r) { geocodeError = 'Address not found'; return; }

      setTargetLocationFromResult(target, r, source);
      toast(`Located: ${r.display_name.split(',').slice(0,3).join(',')}`, 'success');
    } catch {
      geocodeError = 'Geocoding failed — check your connection';
    } finally {
      geocoding = false;
    }
  }

  $: s = $settingsStore;
  $: gardensState = toUiState(gardensLoading, gardensError, gardens.length);

  onMount(async () => {
      gardensLoading = true;
      gardensError = '';
      try {
        gardens = await api.gardens.list();
      } catch (e: unknown) {
        gardensError = (e as Error).message;
        toast(`Failed to load gardens: ${(e as Error).message}`, 'error');
      } finally {
        gardensLoading = false;
      }
  });

  onDestroy(() => {
    clearAddressMatches('new');
    clearAddressMatches('edit');
  });

  async function createGarden() {
    try {
      const g = await api.gardens.create(newGarden);
      gardens = [...gardens, g];
      settingsStore.setGarden(g.id);
      showNewGardenForm = false;
      newGardenAddress = '';
      geocodeError = '';
      clearAddressMatches('new');
      newGarden = { name:'',locationName:'',lat:null,lng:null,usdaZone:6,lastFrostDate:'',firstFrostDate:'',gridRows:12,gridCols:16,timezone:'America/Chicago',notes:'' };
      toast('Garden created!', 'success');
    } catch (e: unknown) { toast((e as Error).message, 'error'); }
  }

  async function saveGarden() {
    if (!editGarden) return;
    try {
      const updated = await api.gardens.update(editGarden.id, editGarden);
      gardens = gardens.map(g => g.id === updated.id ? updated : g);
      gardenStore.setGarden(updated);
      toast('Garden saved', 'success');
    } catch (e: unknown) { toast((e as Error).message, 'error'); }
  }

  async function deleteGarden(g: Garden) {
    if (!confirm(`Delete "${g.name}" and all its cells, plantings, tasks, and harvest data? This cannot be undone.`)) return;
    await api.gardens.delete(g.id);
    gardens = gardens.filter(x => x.id !== g.id);
    if (s.activeGardenId === g.id) {
      settingsStore.setGarden(gardens[0]?.id ?? null);
    }
    toast('Garden deleted', 'success');
  }

  // Data export
  async function exportAll() {
    const data: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      settings: s,
      gardens: [],
    };
    for (const garden of gardens) {
      const [cells, plantings, tasks, harvest, observations] = await Promise.all([
        api.gardens.cells.list(garden.id),
        api.gardens.plantings.list(garden.id),
        api.tasks.list({ gardenId: garden.id }),
        api.harvest.list({ gardenId: garden.id }),
        api.observations.list({ gardenId: garden.id }),
      ]);
      (data.gardens as unknown[]).push({ garden, cells, plantings, tasks, harvest, observations });
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `homestead-backup-${new Date().toISOString().slice(0,10)}.json`;
    a.click(); URL.revokeObjectURL(url);
    toast('Export complete', 'success');
  }

  const TIMEZONES = [
    'America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles',
    'America/Phoenix', 'America/Anchorage', 'Pacific/Honolulu',
    'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Australia/Sydney',
  ];

  // M4: SHTF data portability (encryption-backed export/import)
  let useEncryption = false;
  let exportPassphrase = '';
  let importPassphrase = '';
  let importFile: File | null = null;
  let importDiff: ImportDiff | null = null;
  let importing = false;

  async function onExport() {
    try {
      await downloadExport(useEncryption ? exportPassphrase : undefined);
      toast('Backup exported', 'success');
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`, 'error');
    }
  }

  function onImportFileChosen(e: Event) {
    const input = e.target as HTMLInputElement;
    importFile = input.files?.[0] ?? null;
    importDiff = null;
  }

  async function onPreviewImport() {
    if (!importFile) return;
    try {
      const { payload } = await parseImportFile(importFile, useEncryption ? importPassphrase : undefined);
      validateExport(payload);
      importDiff = await importExport(payload, { dryRun: true });
    } catch (e) {
      toast(`Import preview failed: ${(e as Error).message}`, 'error');
      importDiff = null;
    }
  }

  async function onRunImport() {
    if (!importFile) return;
    importing = true;
    try {
      const { payload } = await parseImportFile(importFile, useEncryption ? importPassphrase : undefined);
      const diff = await importExport(payload);
      toast(`Imported ${diff.added} records${diff.skipped ? ` (${diff.skipped} skipped)` : ''}`, 'success');
      importDiff = null;
      importFile = null;
    } catch (e) {
      toast(`Import failed: ${(e as Error).message}`, 'error');
    } finally {
      importing = false;
    }
  }
</script>

<div class="page-header">
  <h1>Settings</h1>
</div>

<div class="page-body settings-body">
  {#if gardensState.loading}
    <UiStatePanel kind="loading" title="Loading settings" message="Fetching gardens and account preferences." />
  {:else if gardensState.error}
    <UiStatePanel kind="error" title="Settings unavailable" message={gardensState.error} />
  {/if}

  <!-- ── Appearance ───────────────────────────────────────────────────────── -->
  <section class="card">
    <h2>Appearance</h2>
    <div class="setting-row">
      <div><strong>Theme</strong><p>Light or dark mode.</p></div>
      <ThemeToggle />
    </div>
    <div class="setting-row">
      <div><strong>Units</strong><p>Imperial (ft/in/lb) or metric (m/cm/kg).</p></div>
      <div class="toggle-group">
        <button class="toggle-opt" class:is-active={s.units==='imperial'} onclick={() => settingsStore.setUnits('imperial')}>Imperial</button>
        <button class="toggle-opt" class:is-active={s.units==='metric'} onclick={() => settingsStore.setUnits('metric')}>Metric</button>
      </div>
    </div>
  </section>

  <!-- ── API Key ──────────────────────────────────────────────────────────── -->
  <section class="card">
    <h2>API Authentication</h2>
    <p class="section-desc">If the server was started with API_KEY set, enter it here. Leave blank for open/LAN-only access.</p>
    <div class="setting-row">
      <div><strong>API Key</strong><p>Sent as <code>Authorization: Bearer &lt;key&gt;</code>.</p></div>
      <input
        type="password"
        value={s.apiKey}
        onchange={e => settingsStore.setApiKey((e.target as HTMLInputElement).value)}
        placeholder="Leave blank if auth is disabled"
        style="width:280px"
      />
    </div>
  </section>

  <!-- ── Data & Resilience (SHTF) ─────────────────────────────────────────── -->
  <section class="card">
    <h2>Data &amp; Resilience</h2>
    <p class="section-desc">Your data survives anything. Export a portable backup, optionally encrypted, and re-import on any fresh install. No vendor lock-in.</p>

    <div class="setting-row" style="flex-direction:column;align-items:flex-start;gap:10px">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <label style="display:flex;gap:8px;align-items:center;font-size:13px">
          <input type="checkbox" bind:checked={useEncryption} />
          Encrypt backup with passphrase (AES-GCM)
        </label>
      </div>
      {#if useEncryption}
        <input
          type="password"
          bind:value={exportPassphrase}
          placeholder="Passphrase for export"
          style="width:280px"
        />
      {/if}
      <button class="btn btn-primary btn-sm" onclick={onExport}>⬇ Export backup</button>
    </div>

    <hr style="border:none;border-top:1px solid var(--border);margin:16px 0" />

    <div class="setting-row" style="flex-direction:column;align-items:flex-start;gap:10px">
      <strong>Import backup</strong>
      {#if useEncryption}
        <input
          type="password"
          bind:value={importPassphrase}
          placeholder="Passphrase for encrypted import"
          style="width:280px"
        />
      {/if}
      <input type="file" accept="application/json,.json" onchange={onImportFileChosen} />
      {#if importFile}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost btn-sm" onclick={onPreviewImport} disabled={importing}>Preview</button>
          <button class="btn btn-primary btn-sm" onclick={onRunImport} disabled={importing}>
            {importing ? 'Importing…' : 'Import (last-write-wins)'}
          </button>
        </div>
      {/if}
      {#if importDiff}
        <p class="section-desc" style="margin:0">
          Preview: {importDiff.added} records across {importDiff.collections.join(', ')}.
          Conflicts resolve last-write-wins — existing records with the same ID are overwritten.
        </p>
      {/if}
    </div>
  </section>

  <section class="card">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
      <div>
        <h2>Garden Configuration</h2>
        <p class="section-desc">Create, edit, delete, and select the gardens used by this account.</p>
      </div>
      <button class="btn btn-primary btn-sm" onclick={() => showNewGardenForm = !showNewGardenForm}>+ New garden</button>
    </div>

    {#if showNewGardenForm}
      <div class="sub-form">
        <!-- Address lookup -->
        <div class="geocode-row">
          <div style="flex:1">
            <span class="label">Address <span class="label-hint">— auto-fills location + coordinates</span></span>
            <input
              bind:value={newGardenAddress}
              placeholder="123 Maple St, Springfield, IL"
              style="width:100%"
              oninput={() => scheduleAddressMatches(newGardenAddress, 'new')}
              onfocus={() => {
                if (newGardenMatches.length > 0) {
                  newGardenMatchesOpen = true;
                  newGardenActiveMatchIndex = newGardenActiveMatchIndex < 0 ? 0 : newGardenActiveMatchIndex;
                }
              }}
              onblur={() => setTimeout(() => { newGardenMatchesOpen = false; }, 120)}
              onkeydown={e => handleAddressInputKeydown(e, 'new')}
            />
            {#if newGardenMatchesOpen && newGardenMatches.length > 0}
              <div class="geocode-results" role="listbox" aria-label="Address matches">
                {#each newGardenMatches as match, index}
                  <button
                    type="button"
                    class="geocode-result"
                    class:is-active={index === newGardenActiveMatchIndex}
                    onmousedown={e => e.preventDefault()}
                    onclick={() => applyAddressMatch(match, newGarden, 'new')}
                  >
                    <strong>{match.display_name.split(',').slice(0, 2).join(',')}</strong>
                    <div class="geocode-meta">
                      <span class="geocode-chip">{toResultTypeLabel(match)}</span>
                      <span class="geocode-chip">{toConfidenceLabel(newGardenAddress, match)} match</span>
                    </div>
                    <span>
                      {#each highlightTextParts(match.display_name, newGardenAddress) as part}
                        {#if part.match}
                          <mark>{part.text}</mark>
                        {:else}
                          {part.text}
                        {/if}
                      {/each}
                    </span>
                  </button>
                {/each}
              </div>
            {/if}
            {#if newGardenMatchesOpen && newGardenMatches.length > 0}
              <p class="geocode-hint">Use ↑/↓ to navigate, Enter to select, Esc to close.</p>
            {/if}
          </div>
          <button
            class="btn btn-ghost btn-sm geocode-btn"
            onclick={() => geocodeAddress(newGardenAddress, newGarden, 'new')}
            disabled={geocoding || !newGardenAddress}
          >{geocoding ? '…' : '📍 Find'}</button>
        </div>
        {#if geocodeError}<p class="geocode-err">{geocodeError}</p>{/if}
        {#if newGarden.lat}
          <p class="geocode-ok">📍 {newGarden.lat.toFixed(5)}, {newGarden.lng?.toFixed(5)} — coordinates saved</p>
          <button class="btn btn-ghost btn-sm" style="margin-top:6px" onclick={() => openRefineMap('new')}>Refine on map</button>
        {/if}

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
          <div><span class="label">Garden name *</span><input bind:value={newGarden.name} style="width:100%"/></div>
          <div><span class="label">Location label</span><input bind:value={newGarden.locationName} style="width:100%"/></div>
          <div><span class="label">USDA Zone</span>
            <select bind:value={newGarden.usdaZone} style="width:100%">
              {#each [2,3,4,5,6,7,8,9,10,11] as z}<option value={z}>Zone {z}</option>{/each}
            </select>
          </div>
          <div><span class="label">Timezone</span>
            <select bind:value={newGarden.timezone} style="width:100%">
              {#each TIMEZONES as tz}<option value={tz}>{tz}</option>{/each}
            </select>
          </div>
          <div><span class="label">Last frost date</span><input type="date" bind:value={newGarden.lastFrostDate} style="width:100%"/></div>
          <div><span class="label">First frost date</span><input type="date" bind:value={newGarden.firstFrostDate} style="width:100%"/></div>
          <div><span class="label">Grid columns</span><input type="number" bind:value={newGarden.gridCols} min="4" max="60" style="width:100%"/></div>
          <div><span class="label">Grid rows</span><input type="number" bind:value={newGarden.gridRows} min="4" max="40" style="width:100%"/></div>
        </div>
        <textarea bind:value={newGarden.notes} placeholder="Notes…" rows="2" style="width:100%;margin-top:8px"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px">
          <button class="btn btn-primary" onclick={createGarden} disabled={!newGarden.name}>Create garden</button>
          <button class="btn btn-ghost" onclick={() => showNewGardenForm = false}>Cancel</button>
        </div>
      </div>
    {/if}

    <table class="garden-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Location</th>
          <th>Zone</th>
          <th>Grid</th>
          <th class="actions">Actions</th>
        </tr>
      </thead>
      <tbody>
        {#if !gardensState.loading && !gardensState.error && gardens.length === 0}
          <tr>
            <td colspan="5">
              <UiStatePanel kind="empty" title="No gardens yet" message="Create your first garden to enable map, tasks, and planning workflows." />
            </td>
          </tr>
        {:else}
          {#each gardens as garden (garden.id)}
            <tr class="garden-row" class:is-active={s.activeGardenId === garden.id}>
              <td><button class="garden-select" onclick={() => settingsStore.setGarden(garden.id)}>{garden.name}</button></td>
              <td>{garden.locationName || '—'}</td>
              <td>Zone {garden.usdaZone}</td>
              <td>{garden.gridCols}×{garden.gridRows}</td>
              <td>
                <div class="garden-actions">
                  <button class="btn btn-ghost btn-sm" onclick={() => toggleEditGarden(garden)}>Edit</button>
                  <button class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick={() => deleteGarden(garden)}>Delete</button>
                </div>
              </td>
            </tr>
            {#if editGarden?.id === garden.id}
              <tr class="garden-edit-row">
                <td colspan="5">
                  <div class="sub-form">
                    <div class="geocode-row" style="margin-bottom:8px">
                      <div style="flex:1">
                        <span class="label">Re-geocode address</span>
                        <input
                          bind:value={editGardenAddress}
                          placeholder="Enter address to update coordinates…"
                          style="width:100%"
                          oninput={() => scheduleAddressMatches(editGardenAddress, 'edit')}
                          onfocus={() => {
                            if (editGardenMatches.length > 0) {
                              editGardenMatchesOpen = true;
                              editGardenActiveMatchIndex = editGardenActiveMatchIndex < 0 ? 0 : editGardenActiveMatchIndex;
                            }
                          }}
                          onblur={() => setTimeout(() => { editGardenMatchesOpen = false; }, 120)}
                          onkeydown={e => handleAddressInputKeydown(e, 'edit')}
                        />
                        {#if editGardenMatchesOpen && editGardenMatches.length > 0}
                          <div class="geocode-results" role="listbox" aria-label="Address matches">
                            {#each editGardenMatches as match, index}
                              <button
                                type="button"
                                class="geocode-result"
                                class:is-active={index === editGardenActiveMatchIndex}
                                onmousedown={e => e.preventDefault()}
                                onclick={() => applyAddressMatch(match, editGarden!, 'edit')}
                              >
                                <strong>{match.display_name.split(',').slice(0, 2).join(',')}</strong>
                                <div class="geocode-meta">
                                  <span class="geocode-chip">{toResultTypeLabel(match)}</span>
                                  <span class="geocode-chip">{toConfidenceLabel(editGardenAddress, match)} match</span>
                                </div>
                                <span>
                                  {#each highlightTextParts(match.display_name, editGardenAddress) as part}
                                    {#if part.match}
                                      <mark>{part.text}</mark>
                                    {:else}
                                      {part.text}
                                    {/if}
                                  {/each}
                                </span>
                              </button>
                            {/each}
                          </div>
                        {/if}
                        {#if editGardenMatchesOpen && editGardenMatches.length > 0}
                          <p class="geocode-hint">Use ↑/↓ to navigate, Enter to select, Esc to close.</p>
                        {/if}
                      </div>
                      {#if editGarden.lat}
                        <span class="geocode-ok" style="font-size:11px;align-self:flex-end;padding-bottom:4px">
                          📍 {editGarden.lat.toFixed(4)}, {editGarden.lng?.toFixed(4)}
                        </span>
                      {/if}
                    </div>
                    {#if editGarden.lat}
                      <button class="btn btn-ghost btn-sm" style="margin-bottom:8px" onclick={() => openRefineMap('edit')}>Refine on map</button>
                    {/if}
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                      <div><span class="label">Name</span><input bind:value={editGarden.name} style="width:100%"/></div>
                      <div><span class="label">Location label</span><input bind:value={editGarden.locationName} style="width:100%"/></div>
                      <div><span class="label">USDA Zone</span>
                        <select bind:value={editGarden.usdaZone} style="width:100%">
                          {#each [2,3,4,5,6,7,8,9,10,11] as z}<option value={z}>Zone {z}</option>{/each}
                        </select>
                      </div>
                      <div><span class="label">Timezone</span>
                        <select bind:value={editGarden.timezone} style="width:100%">
                          {#each TIMEZONES as tz}<option value={tz}>{tz}</option>{/each}
                        </select>
                      </div>
                      <div><span class="label">Last frost</span><input type="date" bind:value={editGarden.lastFrostDate} style="width:100%"/></div>
                      <div><span class="label">First frost</span><input type="date" bind:value={editGarden.firstFrostDate} style="width:100%"/></div>
                    </div>
                    <textarea bind:value={editGarden.notes} rows="2" style="width:100%;margin-top:8px"></textarea>
                    <div style="display:flex;gap:8px;margin-top:10px">
                      <button class="btn btn-primary" onclick={saveGarden}>Save</button>
                      <button class="btn btn-ghost" onclick={() => { editGarden = null; editGardenAddress = ''; clearAddressMatches('edit'); }}>Cancel</button>
                    </div>
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        {/if}
      </tbody>
    </table>
  </section>

  <!-- ── Data ─────────────────────────────────────────────────────────────── -->
  <section class="card">
    <h2>Data</h2>
    <div class="setting-row">
      <div>
        <strong>Export all data</strong>
        <p>Download a full JSON backup of all gardens, cells, plantings, tasks, observations, and harvest records.</p>
      </div>
      <button class="btn btn-ghost" onclick={exportAll}>Export JSON</button>
    </div>
  </section>
</div>

{#if showRefineMapModal}
  <div class="refine-modal" role="dialog" aria-modal="true" aria-label="Refine garden location on map">
    <button class="refine-modal-backdrop" onclick={closeRefineMap} aria-label="Close refine map"></button>
    <div class="refine-modal-card">
      <div class="refine-modal-header">
        <h3>Refine Location On Map</h3>
        <button class="btn btn-ghost btn-sm" onclick={closeRefineMap}>Close</button>
      </div>
      <p class="refine-modal-note">Click "Pin location" in the map toolbar, then click the exact garden spot.</p>
      <div class="refine-map-shell">
        <SatelliteView
          lat={refinePickedLat ?? refineLat}
          lng={refinePickedLng ?? refineLng}
          locationName={refineTarget === 'new' ? (newGarden.locationName || newGarden.name) : (editGarden?.locationName || editGarden?.name || '')}
          showDrawingTools={false}
          showDeleteSavedButton={false}
          showLocationPicker={true}
          locationPickerButtonLabel="Pin location"
          on:locationPicked={onRefineLocationPicked}
        />
      </div>
      <div class="refine-modal-footer">
        <span class="geocode-ok">📍 {refinePickedLat?.toFixed(5) ?? '—'}, {refinePickedLng?.toFixed(5) ?? '—'}</span>
        <button class="btn btn-primary" disabled={refinePickedLat == null || refinePickedLng == null} onclick={applyRefinedLocation}>Apply refined coordinates</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .settings-body { display:flex;flex-direction:column;gap:18px;max-width:820px; }

  section h2 { font-size:16px;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--border);font-weight:650; }
  .section-desc { font-size:13px;color:var(--text-soft);margin-bottom:14px;line-height:1.55; }

  .setting-row { display:flex;align-items:flex-start;justify-content:space-between;gap:20px;padding:12px 0;border-top:1px solid var(--border); }
  .setting-row:first-of-type { border-top:none; }
  .setting-row strong { display:block;font-size:13.5px;margin-bottom:3px; }
  .setting-row p { font-size:12.5px;color:var(--text-soft);max-width:420px;line-height:1.5; }

  .toggle-group { display:flex;gap:0;flex-shrink:0;background:rgba(255,255,255,0.4);border-radius:var(--r2);padding:3px;border:1px solid var(--border);backdrop-filter:blur(6px); }
  .toggle-opt { padding:6px 14px;border-radius:var(--r);font-size:12px;font-weight:600;border:none;background:transparent;color:var(--text-soft);cursor:pointer;transition:all var(--transition); }
  .toggle-opt.is-active { background:var(--accent);color:#fff;box-shadow:var(--shadow-sm); }

  .garden-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
  }
  .garden-table th,
  .garden-table td {
    padding: 1.25rem;
    text-align: left;
  }
  .garden-table thead tr th {
    font-size: 10.5px;
    letter-spacing: 0.45px;
    color: var(--text-soft);
    padding-bottom: 10px;
  }
  .garden-table tbody tr.garden-row {
    border-radius: 0.5rem;
  }
  .garden-table tbody tr.garden-row td {
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  .garden-table tbody tr.garden-edit-row td {
    padding: 1rem 1.25rem 1.25rem;
  }
  .garden-actions {
    display: inline-flex;
    gap: 6px;
  }
  .garden-actions {
    display: inline-flex;
    gap: 6px;
  }
  .sub-form {
    background: rgba(255,255,255,0.32);
    border-radius: 16px;
    padding: 16px;
    margin: 8px 0;
    border: 1px solid var(--border);
    backdrop-filter: blur(6px);
  }

  .geocode-row { display:flex;align-items:flex-end;gap:10px; }
  .geocode-row > div:first-child { min-width: 0; }
  .geocode-btn { align-self:flex-end;white-space:nowrap; }
  .geocode-err { font-size:12px;color:var(--danger);margin-top:6px;font-weight:500; }
  .geocode-ok  { font-size:12px;color:var(--leaf);margin-top:6px;font-weight:500; }
  .label-hint  { font-size:10px;color:var(--text-soft);font-weight:400; }

  .geocode-results {
    position: static;
    display: grid;
    gap: 4px;
    max-height: 180px;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 6px;
    margin-top: 6px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: color-mix(in srgb, var(--bg-raised) 96%, white 4%);
    box-shadow: var(--shadow-md);
  }

  .geocode-result {
    text-align: left;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 8px 10px;
    background: transparent;
    color: var(--text);
    display: grid;
    gap: 2px;
  }

  .geocode-result:hover,
  .geocode-result.is-active {
    background: rgba(157, 181, 163, 0.16);
    border-color: var(--border);
  }

  .geocode-result strong {
    font-size: 12px;
    font-weight: 650;
  }

  .geocode-result span {
    font-size: 11px;
    color: var(--text-soft);
    line-height: 1.35;
  }

  .geocode-result mark {
    background: rgba(213, 192, 149, 0.45);
    color: inherit;
    border-radius: 3px;
    padding: 0 1px;
  }

  .geocode-meta {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 2px;
  }

  .geocode-chip {
    display: inline-flex;
    align-items: center;
    padding: 2px 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.62);
    color: var(--text-soft);
    font-size: 10px;
    line-height: 1;
  }

  .geocode-hint {
    margin-top: 6px;
    font-size: 10px;
    color: var(--text-soft);
  }

  .refine-modal {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }

  .refine-modal-backdrop {
    position: absolute;
    inset: 0;
    border: none;
    background: rgba(12, 19, 15, 0.52);
    backdrop-filter: blur(4px);
  }

  .refine-modal-card {
    position: relative;
    width: min(920px, 100%);
    background: var(--bg-raised);
    border: 1px solid var(--border-strong);
    border-radius: 16px;
    box-shadow: var(--shadow-lg);
    padding: 14px;
    display: grid;
    gap: 10px;
  }

  .refine-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .refine-modal-header h3 {
    font-size: 16px;
    margin: 0;
  }

  .refine-modal-note {
    margin: 0;
    font-size: 12px;
    color: var(--text-soft);
  }

  .refine-map-shell {
    height: min(60vh, 520px);
    min-height: 320px;
  }

  .refine-modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  code { font-family:monospace;font-size:11px;background:var(--bg-inset);padding:2px 6px;border-radius:4px; }
</style>
