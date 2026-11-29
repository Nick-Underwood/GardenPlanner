<script lang="ts">
  export let kind: 'loading' | 'error' | 'empty' = 'loading';
  export let title = '';
  export let message = '';
</script>

<div class="ui-state ui-state-{kind}" role={kind === 'error' ? 'alert' : 'status'}>
  <strong>{title || (kind === 'loading' ? 'Loading...' : kind === 'error' ? 'Something went wrong' : 'Nothing here yet')}</strong>
  {#if message}<p>{message}</p>{/if}
  <slot />
</div>

<style>
  .ui-state {
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--bg-raised);
    padding: 12px 14px;
    color: var(--text-soft);
    display: grid;
    gap: 6px;
  }

  .ui-state strong {
    color: var(--text);
    font-size: 13px;
  }

  .ui-state p {
    margin: 0;
    font-size: 12px;
  }

  .ui-state-error {
    border-color: rgba(214, 48, 49, 0.3);
    background: rgba(214, 48, 49, 0.08);
  }

  .ui-state-loading {
    border-color: rgba(94, 143, 161, 0.3);
    background: rgba(94, 143, 161, 0.08);
  }
</style>
