<script lang="ts">
  export let onAddToGarden: () => void = () => {};
  export let onCareReminder: () => void = () => {};
  export let onCareGuide: () => void = () => {};
  export let onExport: () => void = () => {};

  let expanded = false;

  function toggle() {
    expanded = !expanded;
  }

  function handleAction(fn: () => void) {
    fn();
    expanded = false;
  }
</script>

<div class="quick-action-fab" class:expanded>
  <button class="fab-main" onclick={toggle} aria-label="Quick actions" aria-expanded={expanded}>
    ➕
  </button>
  {#if expanded}
    <div class="fab-menu">
      <button class="fab-item" onclick={() => handleAction(onAddToGarden)} title="Add to garden">
        🏡 Add to garden
      </button>
      <button class="fab-item" onclick={() => handleAction(onCareReminder)} title="Set care reminder">
        ⏰ Care reminder
      </button>
      <button class="fab-item" onclick={() => handleAction(onCareGuide)} title="View care guide">
        📖 Care guide
      </button>
      <button class="fab-item" onclick={() => handleAction(onExport)} title="Export plant data">
        📤 Export
      </button>
    </div>
  {/if}
</div>

<style>
  .quick-action-fab {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 50;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }

  .fab-main {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    border: none;
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 22px;
    cursor: pointer;
    box-shadow: var(--shadow-lg);
    transition: transform var(--transition), background var(--transition);
  }
  .fab-main:hover { transform: scale(1.08); }
  .quick-action-fab.expanded .fab-main { background: var(--soil); transform: rotate(45deg); }

  .fab-menu {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-end;
    animation: fabMenuIn 0.2s var(--ease);
  }
  @keyframes fabMenuIn {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .fab-item {
    padding: 8px 14px;
    border-radius: 20px;
    border: 1px solid var(--border);
    background: var(--bg-raised);
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: var(--shadow-md);
    white-space: nowrap;
    transition: all var(--transition);
  }
  .fab-item:hover {
    background: var(--accent);
    color: var(--accent-fg);
    border-color: var(--accent);
    transform: translateX(-4px);
  }

  @media (prefers-reduced-motion: reduce) {
    .fab-menu { animation: none; }
    .fab-main:hover { transform: none; }
    .fab-item:hover { transform: none; }
  }

  /* On mobile, move FAB up to avoid dock */
  @media (max-width: 700px) {
    .quick-action-fab {
      bottom: 84px;
      right: 16px;
    }
  }
</style>
