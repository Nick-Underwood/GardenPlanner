<script lang="ts">
  import { createEventDispatcher } from 'svelte';

  export let open = false;
  export let title = '';
  export let subtitle = '';

  const dispatch = createEventDispatcher<{ close: void }>();

  function closeModal() {
    dispatch('close');
  }

  function handleOverlayKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      closeModal();
    }
  }
</script>

{#if open}
  <div
    class="peek-overlay"
    role="button"
    tabindex="0"
    aria-label="Close pop-up card"
    on:click|self={closeModal}
    on:keydown|self={handleOverlayKeydown}
  >
    <div class="peek-card" role="dialog" aria-modal="true" aria-label={title || 'Quick details'}>
      <header class="peek-head">
        <div>
          {#if subtitle}<p class="peek-subtitle">{subtitle}</p>{/if}
          <h3>{title}</h3>
        </div>
        <button class="peek-close" type="button" on:click={closeModal} aria-label="Close">x</button>
      </header>

      <div class="peek-body">
        <slot />
      </div>

      <footer class="peek-footer">
        <slot name="footer" />
      </footer>
    </div>
  </div>
{/if}

<style>
  .peek-overlay {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(24, 33, 27, 0.42);
    backdrop-filter: blur(6px);
  }

  .peek-card {
    width: min(560px, 100%);
    max-height: min(82vh, 700px);
    overflow: auto;
    border-radius: 26px;
    border: 1px solid rgba(111, 145, 123, 0.28);
    background:
      radial-gradient(circle at top right, rgba(157, 181, 163, 0.14), transparent 26%),
      linear-gradient(180deg, rgba(255, 255, 255, 0.34), transparent 52%),
      var(--bg-raised);
    box-shadow: var(--shadow-lg);
    color: var(--text);
  }

  .peek-head {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 18px;
    border-bottom: 1px solid var(--border);
  }

  .peek-subtitle {
    margin: 0 0 4px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-soft);
    font-weight: 700;
  }

  .peek-head h3 {
    margin: 0;
    font-size: 18px;
    line-height: 1.2;
  }

  .peek-close {
    width: 30px;
    height: 30px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: rgba(255, 255, 255, 0.5);
    color: var(--text);
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }

  .peek-body {
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .peek-footer {
    display: flex;
    gap: 8px;
    justify-content: end;
    padding: 12px 18px 16px;
    border-top: 1px solid var(--border);
  }

  @media (max-width: 720px) {
    .peek-overlay {
      align-items: end;
      padding: 10px;
    }

    .peek-card {
      width: 100%;
      max-height: min(88vh, 760px);
      border-bottom-left-radius: 18px;
      border-bottom-right-radius: 18px;
    }
  }
</style>
