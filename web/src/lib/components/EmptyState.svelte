<script lang="ts">
  export let title: string = 'Nothing here yet';
  export let message: string = '';
  export let actionLabel: string | null = null;
  export let onAction: (() => void) | null = null;
  export let icon: string = '📭';
</script>

<div class="empty-state" role="status">
  <span class="empty-icon" aria-hidden="true">{icon}</span>
  <h3 class="empty-title">{title}</h3>
  {#if message}
    <p class="empty-message">{message}</p>
  {/if}
  {#if actionLabel && onAction}
    <button class="btn btn-primary btn-sm empty-action" onclick={onAction}>
      {actionLabel}
    </button>
  {/if}
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 48px 24px;
    text-align: center;
    gap: 8px;
  }
  .empty-icon {
    font-size: 48px;
    opacity: 0.6;
    margin-bottom: 4px;
  }
  .empty-title {
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
    margin: 0;
  }
  .empty-message {
    font-size: 13.5px;
    color: var(--text-soft);
    margin: 0;
    max-width: 320px;
    line-height: 1.5;
  }
  .empty-action {
    margin-top: 8px;
  }
</style>
