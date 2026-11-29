<script lang="ts">
  import { onMount, onDestroy, createEventDispatcher } from 'svelte';

  export let lat: number | null = null;
  export let lng: number | null = null;
  export let locationName: string = '';
  export let boundaryGeoJson: string = '';
  export let showDrawingTools = true;
  export let saveButtonLabel = 'Save lot lines';
  export let deleteButtonLabel = 'Delete saved';
  export let showDeleteSavedButton = true;
  export let showLocationPicker = false;
  export let locationPickerButtonLabel = 'Pin location';
  export let showGridOverlay = false;
  export let gridRows: number | null = null;
  export let gridCols: number | null = null;
  export let geoOriginLat: number | null = null;
  export let geoOriginLng: number | null = null;
  export let geoMetersPerCell: number | null = null;
  export let geoRotationDeg = 0;

  const dispatch = createEventDispatcher<{
    suggestGrid: { rows: number; cols: number; areaFt: number };
    saveBoundary: { boundaryGeoJson: string; areaFt: number; areaAcres: number; points: number };
    polygonSaved: { boundaryGeoJson: string; areaFt: number; areaAcres: number; points: number };
    autoAlignGrid: {
      rows: number;
      cols: number;
      geoOriginLat: number;
      geoOriginLng: number;
      geoMetersPerCell: number;
      geoRotationDeg: number;
      areaFt: number;
    };
    locationPicked: {
      lat: number;
      lng: number;
    };
  }>();

  // ── State ──────────────────────────────────────────────────────────────────
  let mapEl: HTMLDivElement;
  let map: import('leaflet').Map | null = null;
  let L: typeof import('leaflet') | null = null;

  let showLabels = true;
  let drawingMode = false;
  let drawnPoints: [number, number][] = [];
  let polygon: import('leaflet').Polygon | null = null;
  let polyline: import('leaflet').Polyline | null = null;
  let markers: import('leaflet').CircleMarker[] = [];
  let gardenMarker: import('leaflet').Marker | null = null;
  let pickedMarker: import('leaflet').Marker | null = null;
  let labelsLayer: import('leaflet').TileLayer | null = null;
  let gridOverlayLines: import('leaflet').Polyline[] = [];
  let areaFt = 0;
  let areaAcres = 0;
  let suggestedRows = 0;
  let suggestedCols = 0;
  let loadedBoundary = '';
  let pickingLocation = false;

  // ── Lifecycle ──────────────────────────────────────────────────────────────
  onMount(async () => {
    // Dynamic import — leaflet requires browser globals
    const mod = await import('leaflet');
    L = mod.default ?? (mod as unknown as typeof import('leaflet'));
    await import('leaflet/dist/leaflet.css');

    // Default to contiguous US centre if no coords yet
    const initLat = lat ?? 39.5;
    const initLng = lng ?? -98.35;
    const initZoom = lat ? 18 : 4;

    map = L.map(mapEl, {
      center: [initLat, initLng],
      zoom: initZoom,
      zoomControl: true,
    });

    // ESRI World Imagery — high-res satellite, free, no API key
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Imagery &copy; Esri &mdash; Esri, DigitalGlobe, GeoEye, i-cubed, USDA FSA, USGS, AEX, Getmapping, Aerogrid, IGN, IGP, swisstopo, and the GIS User Community',
        maxZoom: 21,
        maxNativeZoom: 19,
      }
    ).addTo(map);

    // OSM street/address labels overlay
    labelsLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        opacity: 0.5,
        maxZoom: 21,
        maxNativeZoom: 19,
      }
    );
    if (showLabels) labelsLayer.addTo(map);

    // Drop a marker at the garden location
    if (lat && lng) placeGardenMarker(lat, lng);

    // Restore persisted lot boundary if present
    loadBoundary(boundaryGeoJson);

    // Click handler for polygon drawing
    map.on('click', onMapClick);
    map.on('dblclick', onMapDblClick);
  });

  onDestroy(() => {
    map?.remove();
    map = null;
  });

  // ── Reactive: fly to new coords when garden changes ────────────────────────
  $: if (map && lat && lng) {
    map.flyTo([lat, lng], 18, { animate: true, duration: 1.2 });
    placeGardenMarker(lat, lng);
  }

  $: if (map && labelsLayer) {
    if (showLabels) labelsLayer.addTo(map);
    else labelsLayer.remove();
  }

  $: if (map) {
    renderGridOverlay();
  }

  $: {
    const normalized = (boundaryGeoJson ?? '').trim();
    if (map && normalized !== loadedBoundary) {
      loadBoundary(normalized);
    }
  }

  // ── Garden marker ──────────────────────────────────────────────────────────
  function placeGardenMarker(la: number, ln: number) {
    if (!L || !map) return;
    gardenMarker?.remove();
    gardenMarker = L.marker([la, ln], {
      title: locationName || 'Garden',
      icon: L.divIcon({
        className: 'garden-pin',
        html: `<div class="pin-inner">🌱</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
      }),
    }).addTo(map);
    if (locationName) gardenMarker.bindPopup(`<strong>${locationName}</strong>`);
  }

  // ── Polygon drawing ────────────────────────────────────────────────────────
  function toggleDrawing() {
    if (!showDrawingTools) return;
    drawingMode = !drawingMode;
    if (!drawingMode) clearDraw();
    if (map) map.getContainer().style.cursor = drawingMode ? 'crosshair' : '';
  }

  function clearDraw() {
    polygon?.remove(); polygon = null;
    polyline?.remove(); polyline = null;
    markers.forEach(m => m.remove()); markers = [];
    drawnPoints = [];
    areaFt = 0; areaAcres = 0;
    suggestedRows = 0; suggestedCols = 0;
  }

  function onMapClick(e: import('leaflet').LeafletMouseEvent) {
    if (pickingLocation && !drawingMode) {
      setPickedLocation(e.latlng.lat, e.latlng.lng);
      return;
    }

    if (!drawingMode || !L || !map) return;

    drawnPoints = [...drawnPoints, [e.latlng.lat, e.latlng.lng]];

    // Vertex dot
    const m = L.circleMarker([e.latlng.lat, e.latlng.lng], {
      radius: 5,
      color: '#fff',
      fillColor: '#7fa889',
      fillOpacity: 1,
      weight: 2,
    }).addTo(map);
    markers = [...markers, m];

    refreshPolyline();
  }

  function toggleLocationPicker() {
    if (!showLocationPicker || !map) return;
    pickingLocation = !pickingLocation;
    map.getContainer().style.cursor = pickingLocation ? 'crosshair' : (drawingMode ? 'crosshair' : '');
  }

  function setPickedLocation(latPoint: number, lngPoint: number) {
    if (!L || !map) return;

    pickedMarker?.remove();
    pickedMarker = L.marker([latPoint, lngPoint], {
      title: 'Refined location',
      icon: L.divIcon({
        className: 'picked-pin',
        html: `<div class="pin-inner">📍</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
      }),
    }).addTo(map);

    pickingLocation = false;
    map.getContainer().style.cursor = drawingMode ? 'crosshair' : '';
    dispatch('locationPicked', { lat: latPoint, lng: lngPoint });
  }

  function onMapDblClick(e: import('leaflet').LeafletMouseEvent) {
    if (!drawingMode || drawnPoints.length < 3 || !L || !map) return;
    // Prevent the default zoom-in on dblclick
    L.DomEvent.stopPropagation(e);

    closeLot();
  }

  function closeLot() {
    if (!L || !map || drawnPoints.length < 3) return;

    polyline?.remove(); polyline = null;

    polygon = L.polygon(drawnPoints as [number, number][], {
      color: '#fff',
      fillColor: 'rgba(127,168,137,0.35)',
      fillOpacity: 0.4,
      weight: 2.5,
      dashArray: '6,4',
    }).addTo(map);

    computeArea();
    drawingMode = false;
    if (map) map.getContainer().style.cursor = '';
  }

  function boundaryToGeoJson(points: [number, number][]): string {
    const ring = points.map(([la, ln]) => [ln, la]);
    const first = ring[0];
    const last = ring[ring.length - 1];
    const isClosed = first && last && first[0] === last[0] && first[1] === last[1];
    const closedRing = isClosed ? ring : [...ring, first];

    return JSON.stringify({
      type: 'Polygon',
      coordinates: [closedRing],
    });
  }

  function parseBoundaryGeoJson(value: string): [number, number][] | null {
    if (!value) return null;
    try {
      const parsed = JSON.parse(value) as {
        type?: string;
        coordinates?: unknown;
      };
      if (parsed.type !== 'Polygon' || !Array.isArray(parsed.coordinates) || !Array.isArray(parsed.coordinates[0])) {
        return null;
      }

      const outer = parsed.coordinates[0] as unknown[];
      const points = outer
        .map((p) => {
          if (!Array.isArray(p) || p.length < 2) return null;
          const lng = Number(p[0]);
          const lat = Number(p[1]);
          if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
          return [lat, lng] as [number, number];
        })
        .filter((p): p is [number, number] => p !== null);

      if (points.length < 3) return null;

      const first = points[0];
      const last = points[points.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) {
        points.pop();
      }

      return points.length >= 3 ? points : null;
    } catch {
      return null;
    }
  }

  function renderBoundary(points: [number, number][]) {
    clearDraw();
    drawnPoints = [...points];

    if (!L || !map) return;
    for (const [latPoint, lngPoint] of drawnPoints) {
      const marker = L.circleMarker([latPoint, lngPoint], {
        radius: 5,
        color: '#fff',
        fillColor: '#7fa889',
        fillOpacity: 1,
        weight: 2,
      }).addTo(map);
      markers = [...markers, marker];
    }

    closeLot();
    if (polygon) {
      map.fitBounds(polygon.getBounds(), { padding: [24, 24], maxZoom: 20 });
    }
  }

  function loadBoundary(value: string) {
    const normalized = value.trim();
    loadedBoundary = normalized;

    if (!normalized) {
      clearDraw();
      return;
    }

    const parsed = parseBoundaryGeoJson(normalized);
    if (!parsed) {
      clearDraw();
      return;
    }

    renderBoundary(parsed);
  }

  function saveBoundary() {
    if (drawnPoints.length < 3) return;
    const nextGeoJson = boundaryToGeoJson(drawnPoints);
    loadedBoundary = nextGeoJson;
    const payload = {
      boundaryGeoJson: nextGeoJson,
      areaFt: Math.round(areaFt),
      areaAcres: Number(areaAcres.toFixed(3)),
      points: drawnPoints.length,
    };
    dispatch('saveBoundary', {
      ...payload,
    });
    dispatch('polygonSaved', payload);
  }

  function autoAlignGridToBoundary() {
    if (drawnPoints.length < 3) return;
    if (suggestedCols < 1 || suggestedRows < 1) {
      computeArea();
    }

    const cols = Math.max(1, suggestedCols);
    const rows = Math.max(1, suggestedRows);
    const lats = drawnPoints.map((p) => p[0]);
    const lngs = drawnPoints.map((p) => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const centerLat = (minLat + maxLat) / 2;

    const heightM = Math.max(0.1, (maxLat - minLat) * 111_320);
    const widthM = Math.max(0.1, (maxLng - minLng) * 111_320 * Math.cos(centerLat * Math.PI / 180));
    const metersPerCell = Number(Math.max(0.25, Math.min(widthM / cols, heightM / rows)).toFixed(3));

    dispatch('autoAlignGrid', {
      rows,
      cols,
      geoOriginLat: maxLat,
      geoOriginLng: minLng,
      geoMetersPerCell: metersPerCell,
      geoRotationDeg: 0,
      areaFt: Math.round(areaFt),
    });
  }

  function deleteBoundary() {
    clearDraw();
    loadedBoundary = '';
    dispatch('saveBoundary', {
      boundaryGeoJson: '',
      areaFt: 0,
      areaAcres: 0,
      points: 0,
    });
  }

  function refreshPolyline() {
    if (!L || !map) return;
    polyline?.remove();
    if (drawnPoints.length < 2) return;
    polyline = L.polyline(drawnPoints as [number, number][], {
      color: '#fff',
      weight: 2,
      dashArray: '5,4',
      opacity: 0.8,
    }).addTo(map);
  }

  // ── Area calculation (shoelace on lat/lng converted to metres) ─────────────
  function computeArea() {
    if (drawnPoints.length < 3 || !L) return;

    // Convert lat/lng to metres using an equirectangular approximation
    const R = 6_371_000; // earth radius metres
    const pts = drawnPoints.map(([la, ln]) => {
      const x = (ln * Math.PI / 180) * R * Math.cos(la * Math.PI / 180);
      const y = la * Math.PI / 180 * R;
      return { x, y };
    });

    // Shoelace theorem
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      a += pts[j].x * pts[i].y;
      a -= pts[i].x * pts[j].y;
    }
    const areaSqM = Math.abs(a) / 2;
    areaFt = areaSqM * 10.7639;   // m² → ft²
    areaAcres = areaSqM / 4046.86;

    // Suggest a grid: bounding box → cols × rows (1 cell = 2 ft)
    const lats = drawnPoints.map(p => p[0]);
    const lngs = drawnPoints.map(p => p[1]);
    const dLat = Math.max(...lats) - Math.min(...lats);
    const dLng = Math.max(...lngs) - Math.min(...lngs);
    const heightFt = dLat * 111_320 * 3.28084;
    const widthFt  = dLng * 111_320 * Math.cos(lats[0] * Math.PI / 180) * 3.28084;
    suggestedCols = Math.max(4, Math.min(60, Math.round(widthFt  / 2)));
    suggestedRows = Math.max(4, Math.min(40, Math.round(heightFt / 2)));
  }

  function applySuggestedGrid() {
    dispatch('suggestGrid', { rows: suggestedRows, cols: suggestedCols, areaFt: Math.round(areaFt) });
  }

  function localMetersToLatLng(originLat: number, originLng: number, eastM: number, northM: number): [number, number] {
    const lat = originLat + (northM / 111_320);
    const lngScale = 111_320 * Math.cos(originLat * Math.PI / 180);
    const lng = originLng + (eastM / (lngScale || 1));
    return [lat, lng];
  }

  function rotatedPoint(originLat: number, originLng: number, row: number, col: number, metersPerCell: number, rotationDeg: number): [number, number] {
    const theta = rotationDeg * Math.PI / 180;
    const east = col * metersPerCell;
    const north = -row * metersPerCell;

    const eastRot = east * Math.cos(theta) - north * Math.sin(theta);
    const northRot = east * Math.sin(theta) + north * Math.cos(theta);
    return localMetersToLatLng(originLat, originLng, eastRot, northRot);
  }

  function clearGridOverlay() {
    gridOverlayLines.forEach((line) => line.remove());
    gridOverlayLines = [];
  }

  function renderGridOverlay() {
    if (!L || !map) return;
    clearGridOverlay();

    if (!showGridOverlay) return;
    if (!gridRows || !gridCols || geoOriginLat == null || geoOriginLng == null || geoMetersPerCell == null || geoMetersPerCell <= 0) {
      return;
    }

    for (let r = 0; r <= gridRows; r++) {
      const start = rotatedPoint(geoOriginLat, geoOriginLng, r, 0, geoMetersPerCell, geoRotationDeg);
      const end = rotatedPoint(geoOriginLat, geoOriginLng, r, gridCols, geoMetersPerCell, geoRotationDeg);
      gridOverlayLines.push(L.polyline([start, end], {
        color: '#93c5a3',
        weight: 1,
        opacity: 0.58,
      }).addTo(map));
    }

    for (let c = 0; c <= gridCols; c++) {
      const start = rotatedPoint(geoOriginLat, geoOriginLng, 0, c, geoMetersPerCell, geoRotationDeg);
      const end = rotatedPoint(geoOriginLat, geoOriginLng, gridRows, c, geoMetersPerCell, geoRotationDeg);
      gridOverlayLines.push(L.polyline([start, end], {
        color: '#93c5a3',
        weight: 1,
        opacity: 0.58,
      }).addTo(map));
    }
  }
</script>

<div class="sat-wrap">
  <!-- ── Toolbar ───────────────────────────────────────────────────────────── -->
  <div class="sat-toolbar">
    <label class="toolbar-toggle">
      <input type="checkbox" bind:checked={showLabels} />
      Street labels
    </label>

    {#if showDrawingTools}
      <button
        class="toolbar-btn"
        class:drawing={drawingMode}
        on:click={toggleDrawing}
        title="Click to place lot-line vertices. Double-click to close the polygon."
      >
        {#if drawingMode}
          ✕ Cancel draw
        {:else}
          ✏ Draw lot lines
        {/if}
      </button>

      {#if drawnPoints.length > 0 && !drawingMode}
        <button class="toolbar-btn danger" on:click={clearDraw}>Clear</button>
      {/if}

      {#if drawingMode && drawnPoints.length >= 3}
        <button class="toolbar-btn accent" on:click={closeLot}>Close polygon</button>
      {/if}

      {#if !drawingMode && drawnPoints.length >= 3}
        <button class="toolbar-btn accent" on:click={saveBoundary}>{saveButtonLabel}</button>
      {/if}

      {#if !drawingMode && drawnPoints.length >= 3}
        <button class="toolbar-btn" on:click={autoAlignGridToBoundary}>Auto-align grid</button>
      {/if}

      {#if showDeleteSavedButton && !drawingMode && boundaryGeoJson}
        <button class="toolbar-btn danger" on:click={deleteBoundary}>{deleteButtonLabel}</button>
      {/if}
    {/if}

    {#if showLocationPicker}
      <button
        class="toolbar-btn"
        class:drawing={pickingLocation}
        on:click={toggleLocationPicker}
        title="Click the map to place an exact garden pin"
      >
        {#if pickingLocation}
          ✕ Cancel pin
        {:else}
          📍 {locationPickerButtonLabel}
        {/if}
      </button>
    {/if}
  </div>

  <!-- ── Drawing hint ──────────────────────────────────────────────────────── -->
  {#if drawingMode}
    <div class="draw-hint">
      Click to add vertices &nbsp;·&nbsp; Double-click or "Close polygon" to finish
      {#if drawnPoints.length > 0}&nbsp;· {drawnPoints.length} point{drawnPoints.length !== 1 ? 's' : ''}{/if}
    </div>
  {/if}

  <!-- ── Map container ────────────────────────────────────────────────────── -->
  <div class="map-el" bind:this={mapEl}></div>

  <!-- ── Area / grid suggestion overlay ───────────────────────────────────── -->
  {#if areaFt > 0}
    <div class="area-card">
      <div class="area-nums">
        <span class="area-big">{Math.round(areaFt).toLocaleString()} ft²</span>
        <span class="area-small">{areaAcres.toFixed(3)} ac</span>
      </div>
      {#if suggestedCols > 0}
        <div class="grid-suggest">
          Suggested grid: <strong>{suggestedCols} × {suggestedRows}</strong>
          <span class="suggest-note">(2 ft cells)</span>
          <button class="toolbar-btn accent sm" on:click={applySuggestedGrid}>
            Apply to garden
          </button>
          {#if showDrawingTools}
            <button class="toolbar-btn sm" on:click={autoAlignGridToBoundary}>
              Auto-align
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  <!-- ── No-coords placeholder ─────────────────────────────────────────────── -->
  {#if !lat && !lng}
    <div class="no-coords">
      <p>No location set. Add an address in <a href="/settings">Settings → Gardens</a> to fly here automatically.</p>
    </div>
  {/if}
</div>

<style>
  .sat-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: color-mix(in srgb, var(--bg-raised) 88%, #1a2a22);
    border-radius: var(--r2);
    overflow: hidden;
    border: 1px solid var(--border);
    min-height: 0;
  }

  .map-el {
    flex: 1;
    min-height: 320px; /* Leaflet needs an explicit height floor */
  }

  @media (max-width: 960px) {
    .sat-wrap {
      height: auto;
    }
    .map-el {
      flex: none;
      width: 100%;
      aspect-ratio: 1;
      min-height: unset;
      max-height: 70dvh;
    }
  }

  /* ── Toolbar ─────────────────────────────────────────────────────────── */
  .sat-toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    background: rgba(20, 35, 28, 0.72);
    backdrop-filter: blur(8px);
    z-index: 500;
    flex-shrink: 0;
  }

  .toolbar-toggle {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: #e5f0e7;
    cursor: pointer;
    user-select: none;
  }

  .toolbar-btn {
    padding: 4px 10px;
    border-radius: var(--r);
    border: 1px solid rgba(229,240,231,0.26);
    background: rgba(229,240,231,0.13);
    color: #e5f0e7;
    font-size: 12px;
    cursor: pointer;
    transition: background 0.1s;
  }
  .toolbar-btn:hover { background: rgba(229,240,231,0.24); }
  .toolbar-btn.drawing { background: rgba(183,143,71,0.48); border-color: rgba(183,143,71,0.65); }
  .toolbar-btn.accent  { background: rgba(127,168,137,0.62); border-color: rgba(169,195,175,0.74); color: #f4fff6; }
  .toolbar-btn.danger  { background: rgba(160,50,40,0.5); }
  .toolbar-btn.sm      { padding: 3px 8px; font-size: 11px; }

  /* ── Draw hint ───────────────────────────────────────────────────────── */
  .draw-hint {
    position: absolute;
    bottom: 60px;
    left: 50%;
    transform: translateX(-50%);
    padding: 6px 14px;
    background: rgba(22,35,28,0.74);
    color: #e5f0e7;
    font-size: 12px;
    border-radius: 20px;
    z-index: 600;
    pointer-events: none;
    white-space: nowrap;
  }

  /* ── Area card ───────────────────────────────────────────────────────── */
  .area-card {
    position: absolute;
    bottom: 40px;
    right: 10px;
    background: rgba(20,35,28,0.78);
    backdrop-filter: blur(6px);
    border: 1px solid rgba(229,240,231,0.18);
    border-radius: var(--r2);
    padding: 10px 14px;
    z-index: 600;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 180px;
  }

  .area-nums { display: flex; align-items: baseline; gap: 8px; }
  .area-big  { font-size: 18px; font-weight: 700; color: #d9efde; }
  .area-small{ font-size: 12px; color: #b9cfc0; }

  .grid-suggest {
    font-size: 12px;
    color: #e5f0e7;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .suggest-note { color: #a6b8ab; font-size: 11px; }

  /* ── No-coords overlay ───────────────────────────────────────────────── */
  .no-coords {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(20,35,28,0.55);
    z-index: 600;
    pointer-events: none;
  }
  .no-coords p {
    background: rgba(20,35,28,0.82);
    color: #e5f0e7;
    padding: 14px 20px;
    border-radius: var(--r2);
    font-size: 13px;
    text-align: center;
    pointer-events: auto;
  }
  .no-coords a { color: #cfe6d5; }

  /* ── Leaflet pin icon ────────────────────────────────────────────────── */
  :global(.garden-pin) { background: none !important; border: none !important; }
  :global(.pin-inner) {
    width: 32px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    filter: drop-shadow(0 2px 4px rgba(0,0,0,0.6));
  }

  /* ── Leaflet attribution position fix ───────────────────────────────── */
  :global(.leaflet-bottom.leaflet-right) { right: 6px; bottom: 4px; }
</style>
