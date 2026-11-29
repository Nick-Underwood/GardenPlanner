<script lang="ts">
  import type { GuideTimelineItem } from '$lib/guides/primitives.js';

  export let items: GuideTimelineItem[] = [];
</script>

<section class="guide-block" aria-label="Guide timeline">
  <h3>Timeline</h3>
  <ol class="timeline-list">
    {#each items as item (item.id)}
      <li class={`timeline-item ${item.phase}`}>
        <span class="timeline-label">{item.label}</span>
        <span class="timeline-detail">{item.detail}</span>
      </li>
    {/each}
  </ol>
</section>

<style>
  .guide-block { margin-top: 14px; }
  .guide-block h3 { margin: 0 0 8px 0; font-size: 14px; }
  .timeline-list { display: grid; gap: 6px; margin: 0; padding-left: 18px; }
  .timeline-item { display: grid; gap: 2px; }
  .timeline-label { font-weight: 600; font-size: 13px; }
  .timeline-detail { color: var(--text-soft); font-size: 12px; }
  .timeline-item.start .timeline-label { color: #2f6e9d; }
  .timeline-item.grow .timeline-label { color: #3a7b4a; }
  .timeline-item.harvest .timeline-label { color: #8c5a2a; }
</style>
