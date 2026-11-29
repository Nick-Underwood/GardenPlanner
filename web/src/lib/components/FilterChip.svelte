<script lang="ts">
  export let label: string;
  export let value: string;
  export let count: number | null = null;
  export let onRemove: (value: string) => void = () => {};
</script>

<div class="filter-chip">
  <span class="chip-label">{label}</span>
  {#if count !== null}
    <span class="chip-count">{count}</span>
  {/if}
  <button class="chip-remove" onclick={() => onRemove(value)} aria-label={`Remove filter: ${label}`}>✕</button>
</div>

<style>
  .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px 4px 12px;
    border-radius: 20px;
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    animation: chipPop 0.15s var(--ease);
  }
  .chip-count {
    background: rgba(255,255,255,0.25);
    border-radius: 10px;
    padding: 0 6px;
    font-size: 11px;
  }
  .chip-remove {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font-size: 12px;
    opacity: 0.7;
    padding: 0 2px;
    line-height: 1;
  }
  .chip-remove:hover { opacity: 1; }

  @keyframes chipPop {
    from { opacity: 0; transform: scale(0.8); }
    to { opacity: 1; transform: scale(1); }
  }

  @media (prefers-reduced-motion: reduce) {
    .filter-chip { animation: none; }
  }
</style>
