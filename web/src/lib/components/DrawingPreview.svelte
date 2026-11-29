<script lang="ts">
  import { mapViewStore } from '$lib/stores/index.js';
  import type { Garden } from '$lib/types.js';
  import { measureDraft, polygonArea, formatLength, formatArea } from '$lib/measure.js';

  export let garden: Garden | null | undefined;

  $: cols = garden?.gridCols ?? 0;
  $: rows = garden?.gridRows ?? 0;
  $: cs = garden?.cellSizePx ?? 40;

  // Reactive reads from the ephemeral drawing session.
  $: isDrawing = $mapViewStore.isDrawing;
  $: drawingTool = $mapViewStore.drawingTool;
  $: draftPoints = $mapViewStore.draftPoints;
  $: hover = $mapViewStore.hoverPoint;
  $: snapEnabled = $mapViewStore.snapEnabled;
  $: showMeasurements = $mapViewStore.showMeasurements;

  // MAP-302: live draft measurements (placed segments + rubber-band to hover).
  $: draftXY = draftPoints.map((p) => ({ x: p.x, y: p.y }));
  $: draftLengthWorld = measureDraft(draftXY, hover);
  $: draftAreaWorld = drawingTool === 'polygon'
    ? polygonArea(hover ? [...draftXY, hover] : draftXY)
    : 0;

  // The "live" point is the hover cursor when actively drawing (non-circle).
  $: preview = isDrawing && drawingTool !== 'select'
    ? (drawingTool === 'circle'
        ? draftPoints
        : [...draftPoints, ...(hover ? [hover] : [])])
    : [];

  $: hasEnough = draftPoints.length >= (drawingTool === 'circle' ? 1 : 2);

  function pointsAttr(pts: { x: number; y: number }[]): string {
    return pts.map((p) => `${p.x},${p.y}`).join(' ');
  }
</script>

{#if garden && isDrawing && drawingTool !== 'select'}
  <svg
    class="drawing-preview"
    viewBox="0 0 {cols * cs} {rows * cs}"
    width={cols * cs}
    height={rows * cs}
    aria-hidden="true"
  >
    <!-- Placed + live segment preview -->
    {#if preview.length >= 2}
      {#if drawingTool === 'circle'}
        <circle
          cx={preview[0].x}
          cy={preview[0].y}
          r={Math.hypot(preview[preview.length - 1].x - preview[0].x, preview[preview.length - 1].y - preview[0].y)}
          fill="rgba(213,193,143,0.25)"
          stroke="#8a7340"
          stroke-width="2"
          stroke-dasharray="6 4"
        />
      {:else}
        <polyline
          points={pointsAttr(preview)}
          fill={drawingTool === 'polygon' ? 'rgba(138,168,121,0.18)' : 'none'}
          stroke={drawingTool === 'polyline' ? '#587d6a' : '#6f8d73'}
          stroke-width="3"
          stroke-dasharray="7 4"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
      {/if}
    {:else if preview.length === 1}
      <circle cx={preview[0].x} cy={preview[0].y} r="5" fill="#6f8d73" />
    {/if}

    <!-- Placed vertex markers -->
    {#each draftPoints as p, i}
      <circle cx={p.x} cy={p.y} r="4" fill="#4b6a3f" stroke="#fff" stroke-width="1.5" />
      <text x={p.x} y={p.y - 8} font-size="9" fill="#4b6a3f" text-anchor="middle">{i + 1}</text>
    {/each}

    <!-- Live cursor + snap ring -->
    {#if hover && drawingTool !== 'circle'}
      {#if snapEnabled}
        <circle cx={hover.x} cy={hover.y} r="9" fill="none" stroke="#2f7d4f" stroke-width="1.5" opacity="0.9" />
      {/if}
      <circle cx={hover.x} cy={hover.y} r="3" fill={snapEnabled ? '#2f7d4f' : '#888'} />
    {/if}

    <!-- Vertex-count hint when ready to close -->
    {#if hasEnough && drawingTool !== 'circle' && hover}
      <text x={hover.x + 12} y={hover.y - 12} font-size="10" fill="#2f7d4f">dbl-click / Enter to finish</text>
    {/if}

    <!-- MAP-302: live dimension label -->
    {#if showMeasurements && hover && draftPoints.length >= 1 && drawingTool !== 'circle'}
      <text
        class="measure-label"
        x={hover.x + 12}
        y={hover.y + 18}
        font-size="11"
        font-weight="600"
        fill="#1f5130"
      >{drawingTool === 'polygon' ? 'perimeter ' : ''}{formatLength(draftLengthWorld, cs)}{drawingTool === 'polygon' && draftAreaWorld > 0 ? ` · ${formatArea(draftAreaWorld, cs)}` : ''}</text>
    {/if}
    {#if showMeasurements && drawingTool === 'circle' && draftPoints.length === 1 && hover}
      <text
        class="measure-label"
        x={hover.x + 12}
        y={hover.y + 18}
        font-size="11"
        font-weight="600"
        fill="#1f5130"
      >r {formatLength(Math.hypot(hover.x - draftPoints[0].x, hover.y - draftPoints[0].y), cs)}</text>
    {/if}
  </svg>
{/if}

<style>
  .drawing-preview {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
    z-index: 3;
  }
</style>
