<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import type { Garden, Parcel, Zone } from '../types.js';

  export let garden: Garden;
  export let parcels: Parcel[] = [];
  export let zones: Zone[] = [];
  export let spatialScaleMode: 'bed' | 'zone' | 'parcel' | 'homestead' = 'bed';
  export let showSpatialOverlay = true;
  export let selectedScope: { type: 'homestead' | 'parcel' | 'zone' | null; id: number | null } = {
    type: null,
    id: null,
  };

  const dispatch = createEventDispatcher<{
    spatialselect: { type: 'homestead' | 'parcel' | 'zone'; id: number | null; name: string };
  }>();

  type Point = { x: number; y: number };

  function parseBoundaryPoints(boundaryGeoJson: string): Point[] {
    if (!boundaryGeoJson?.trim()) return [];

    try {
      const parsed = JSON.parse(boundaryGeoJson) as unknown;

      if (Array.isArray(parsed)) {
        return normalizePoints(parsed);
      }

      if (!parsed || typeof parsed !== 'object') return [];
      const objectValue = parsed as Record<string, unknown>;

      if (Array.isArray(objectValue.points)) {
        return normalizePoints(objectValue.points);
      }

      const type = String(objectValue.type ?? '');
      if (type === 'Polygon' && Array.isArray(objectValue.coordinates)) {
        const rings = objectValue.coordinates as unknown[];
        if (Array.isArray(rings[0])) return normalizePoints(rings[0] as unknown[]);
      }

      if (type === 'MultiPolygon' && Array.isArray(objectValue.coordinates)) {
        const polys = objectValue.coordinates as unknown[];
        if (Array.isArray(polys[0]) && Array.isArray((polys[0] as unknown[])[0])) {
          return normalizePoints((polys[0] as unknown[])[0] as unknown[]);
        }
      }
    } catch {
      return [];
    }

    return [];
  }

  function normalizePoints(rawPoints: unknown[]): Point[] {
    const points: Point[] = [];

    for (const raw of rawPoints) {
      if (Array.isArray(raw) && raw.length >= 2) {
        const x = Number(raw[0]);
        const y = Number(raw[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
        continue;
      }

      if (raw && typeof raw === 'object') {
        const point = raw as { x?: unknown; y?: unknown };
        const x = Number(point.x);
        const y = Number(point.y);
        if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
      }
    }

    return points;
  }

  function pointsLookLikeLatLng(points: Point[]) {
    if (points.length === 0) return false;
    return points.every((p) => Math.abs(p.x) <= 180 && Math.abs(p.y) <= 90);
  }

  function pointsToPath(points: Point[]): string {
    if (points.length < 3) return '';
    const [first, ...rest] = points;
    let path = `M ${first.x} ${first.y}`;
    for (const point of rest) {
      path += ` L ${point.x} ${point.y}`;
    }
    path += ' Z';
    return path;
  }

  $: canvasWidth = garden.gridCols * garden.cellSizePx;
  $: canvasHeight = garden.gridRows * garden.cellSizePx;

  $: homesteadPath = (() => {
    const points = parseBoundaryPoints(garden.boundaryGeoJson);
    if (pointsLookLikeLatLng(points)) return '';
    return pointsToPath(points);
  })();

  $: parcelShapes = parcels
    .map((parcel) => {
      const points = parseBoundaryPoints(parcel.boundaryGeoJson);
      if (pointsLookLikeLatLng(points)) return { id: parcel.id, name: parcel.name, path: '' };
      return { id: parcel.id, name: parcel.name, path: pointsToPath(points) };
    })
    .filter((shape) => !!shape.path);

  $: zoneShapes = zones
    .map((zone) => {
      const points = parseBoundaryPoints(zone.boundaryGeoJson);
      if (pointsLookLikeLatLng(points)) return { id: zone.id, name: zone.name, path: '' };
      return { id: zone.id, name: zone.name, path: pointsToPath(points) };
    })
    .filter((shape) => !!shape.path);

  $: showHomestead = showSpatialOverlay && spatialScaleMode === 'homestead';
  $: showParcels = showSpatialOverlay && (spatialScaleMode === 'homestead' || spatialScaleMode === 'parcel');
  $: showZones = showSpatialOverlay && (spatialScaleMode === 'zone' || spatialScaleMode === 'bed');

  function emitSelection(type: 'homestead' | 'parcel' | 'zone', id: number | null, name: string) {
    dispatch('spatialselect', { type, id, name });
  }

  function onShapeKeyDown(event: KeyboardEvent, type: 'homestead' | 'parcel' | 'zone', id: number | null, name: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    emitSelection(type, id, name);
  }
</script>

<div class="spatial-host" style="width:{canvasWidth}px; height:{canvasHeight}px;">
  <div class="spatial-bed-surface">
    <slot />
  </div>

  {#if showSpatialOverlay}
    <svg
      class="spatial-overlay"
      viewBox="0 0 {canvasWidth} {canvasHeight}"
      width={canvasWidth}
      height={canvasHeight}
      aria-hidden="true"
    >
      {#if showHomestead && homesteadPath}
        <path
          class="homestead-path"
          class:is-selected={selectedScope.type === 'homestead'}
          d={homesteadPath}
          role="button"
          tabindex="0"
          aria-label="Select homestead"
          on:click={() => emitSelection('homestead', null, 'Homestead')}
          on:keydown={(event) => onShapeKeyDown(event, 'homestead', null, 'Homestead')}
        />
      {/if}

      {#if showParcels}
        {#each parcelShapes as shape (shape.id)}
          <path
            class="parcel-path"
            class:is-selected={selectedScope.type === 'parcel' && selectedScope.id === shape.id}
            d={shape.path}
            role="button"
            tabindex="0"
            aria-label={`Select parcel ${shape.name}`}
            on:click={() => emitSelection('parcel', shape.id, shape.name)}
            on:keydown={(event) => onShapeKeyDown(event, 'parcel', shape.id, shape.name)}
          />
        {/each}
      {/if}

      {#if showZones}
        {#each zoneShapes as shape (shape.id)}
          <path
            class="zone-path"
            class:is-selected={selectedScope.type === 'zone' && selectedScope.id === shape.id}
            d={shape.path}
            role="button"
            tabindex="0"
            aria-label={`Select zone ${shape.name}`}
            on:click={() => emitSelection('zone', shape.id, shape.name)}
            on:keydown={(event) => onShapeKeyDown(event, 'zone', shape.id, shape.name)}
          />
        {/each}
      {/if}
    </svg>
  {/if}

  <div class="spatial-badge" aria-hidden="true">
    <span>{spatialScaleMode.toUpperCase()}</span>
    <span>{parcels.length} parcels</span>
    <span>{zones.length} zones</span>
  </div>
</div>

<style>
  .spatial-host {
    position: relative;
  }

  .spatial-bed-surface {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 1;
  }

  .spatial-overlay {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 2;
    pointer-events: none;
    overflow: visible;
  }

  .homestead-path {
    fill: rgba(95, 129, 111, 0.08);
    stroke: rgba(74, 99, 81, 0.8);
    stroke-width: 3;
    stroke-dasharray: 10 5;
    pointer-events: auto;
    cursor: pointer;
  }

  .parcel-path {
    fill: rgba(138, 168, 121, 0.09);
    stroke: rgba(78, 108, 60, 0.78);
    stroke-width: 2.2;
    stroke-dasharray: 8 4;
    pointer-events: auto;
    cursor: pointer;
  }

  .zone-path {
    fill: rgba(89, 137, 160, 0.09);
    stroke: rgba(72, 113, 132, 0.8);
    stroke-width: 1.6;
    stroke-dasharray: 5 4;
    pointer-events: auto;
    cursor: pointer;
  }

  .homestead-path.is-selected,
  .parcel-path.is-selected,
  .zone-path.is-selected {
    filter: drop-shadow(0 0 3px rgba(17, 39, 28, 0.5));
    stroke-width: 3.4;
  }

  .spatial-badge {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 3;
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 11px;
    font-weight: 700;
    color: #193025;
    background: rgba(240, 249, 243, 0.9);
    border: 1px solid rgba(58, 88, 70, 0.35);
    border-radius: 999px;
    padding: 4px 9px;
    box-shadow: 0 2px 8px rgba(22, 38, 29, 0.16);
    pointer-events: none;
  }
</style>
