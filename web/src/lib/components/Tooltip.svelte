<script lang="ts">
  export let text: string = '';
  export let position: 'top' | 'bottom' | 'left' | 'right' = 'top';
  export let show: boolean = false;

  let tooltipEl: HTMLDivElement | null = null;
  let visible = false;

  function showTooltip() {
    visible = true;
  }

  function hideTooltip() {
    visible = false;
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      visible = false;
    }
  }
</script>

{#if show}
  <div
    class="tooltip tooltip-{position}"
    role="tooltip"
    aria-hidden={!visible}
    bind:this={tooltipEl}
  >
    {text}
  </div>
{/if}

<style>
  .tooltip {
    position: fixed;
    z-index: 9999;
    padding: 6px 10px;
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    box-shadow: var(--shadow-md);
    border: 1px solid var(--border-strong);
    pointer-events: none;
    animation: tooltipFadeIn 150ms var(--ease);
  }

  .tooltip-top {
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
  }

  .tooltip-bottom {
    top: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
  }

  .tooltip-left {
    right: calc(100% + 8px);
    top: 50%;
    transform: translateY(-50%);
  }

  .tooltip-right {
    left: calc(100% + 8px);
    top: 50%;
    transform: translateY(-50%);
  }

  @keyframes tooltipFadeIn {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: reduce) {
    .tooltip { animation: none; }
  }
</style>
