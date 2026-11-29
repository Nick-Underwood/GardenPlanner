<script lang="ts">
  import type { Garden, DesignValidationFinding } from '$lib/types.js';
  import { findingMarkers } from '$lib/analysisOverlay.js';
  import type { SeverityFilter } from '$lib/validationFindings.js';

  export let garden: Garden | null | undefined;
  export let findings: DesignValidationFinding[] | null | undefined = null;
  export let filter: SeverityFilter = { high: true, medium: true, low: true };

  $: cols = garden?.gridCols ?? 0;
  $: rows = garden?.gridRows ?? 0;
  $: cs = garden?.cellSizePx ?? 40;

  // MAP-503: located findings → colored canvas markers (same severity filter
  // semantics as the analysis panel's findings list).
  $: markers = findingMarkers(findings, filter);
</script>

{#if garden && markers.length > 0}
  <svg
    class="analysis-overlay"
    viewBox="0 0 {cols * cs} {rows * cs}"
    width={cols * cs}
    height={rows * cs}
    data-testid="analysis-overlay"
    aria-hidden="true"
  >
    {#each markers as marker (marker.id)}
      <g data-testid="finding-marker" data-severity={marker.severity}>
        <circle
          cx={marker.x}
          cy={marker.y}
          r="11"
          fill={marker.color}
          fill-opacity="0.2"
          stroke={marker.color}
          stroke-width="2"
        />
        <circle cx={marker.x} cy={marker.y} r="3.5" fill={marker.color} />
        <title>{marker.title}</title>
      </g>
    {/each}
  </svg>
{/if}

<style>
  .analysis-overlay {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
    z-index: 4;
  }
</style>
