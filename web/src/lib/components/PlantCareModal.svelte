<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type { PlantTemplate } from '$lib/types.js';
  import { trapFocus, storeFocus, returnFocus } from '$lib/a11y.js';

  export let plant: PlantTemplate | null = null;
  export let open = false;

  let modalContent: HTMLDivElement | null = null;
  let triggerElement: HTMLElement | null = null;
  let cleanupTrap: (() => void) | null = null;

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  // When the modal opens (via bind:open from parent), trap focus
  $: if (open) {
    triggerElement = storeFocus();
    void tick().then(() => {
      if (modalContent) {
        cleanupTrap?.();
        cleanupTrap = trapFocus(modalContent);
        const firstFocusable = modalContent.querySelector<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        firstFocusable?.focus();
      }
    });
  }

  function closeModal() {
    open = false;
    if (cleanupTrap) {
      cleanupTrap();
      cleanupTrap = null;
    }
    returnFocus(triggerElement);
    triggerElement = null;
  }

  onDestroy(() => {
    cleanupTrap?.();
  });

  function handleOverlayKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      closeModal();
    }
  }

  function embedYoutubeUrl(url: string | undefined): string | undefined {
    if (!url) return undefined;
    // Convert youtube.com/watch?v=ID or youtu.be/ID to embed format
    if (url.includes('youtube.com')) {
      const match = url.match(/v=([^&]*)/);
      return match ? `https://www.youtube.com/embed/${match[1]}` : undefined;
    }
    if (url.includes('youtu.be')) {
      const match = url.match(/youtu\.be\/([^?]*)/);
      return match ? `https://www.youtube.com/embed/${match[1]}` : undefined;
    }
    // If already embed URL, return as-is
    if (url.includes('youtube.com/embed')) return url;
    return undefined;
  }
</script>

{#if open && plant}
  <div
    class="modal-overlay"
    role="button"
    tabindex="0"
    aria-label="Close care guide"
    on:click|self={closeModal}
    on:keydown|self={handleOverlayKeydown}
  >
    <div class="modal-content" bind:this={modalContent} role="dialog" aria-modal="true" aria-label={`${plant.name} care guide`}>
      <!-- Header -->
      <div class="modal-header">
        <div class="header-title">
          <span class="plant-emoji">{plant.emoji}</span>
          <div>
            <h2>{plant.name} Care Guide</h2>
            <span class="subtitle">{plant.category}</span>
          </div>
        </div>
        <button class="close-btn" on:click={closeModal}>✕</button>
      </div>

      <!-- Main care video -->
      {#if plant.careVideoUrl}
        <div class="care-video-section">
          <h3>📺 Video Guide</h3>
          {#if embedYoutubeUrl(plant.careVideoUrl)}
            {@const embedUrl = embedYoutubeUrl(plant.careVideoUrl)}
            <div class="video-embed">
              <iframe
                width="100%"
                height="300"
                src={embedUrl}
                title="Care Guide Video"
                frameborder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
              ></iframe>
            </div>
          {:else}
            <a href={plant.careVideoUrl} target="_blank" rel="noopener noreferrer" class="video-link">
              🎬 Watch care video (opens in new tab)
            </a>
          {/if}
        </div>
      {/if}

      <!-- Verbose instructions -->
      {#if plant.careInstructionsText}
        <div class="instructions-section">
          <h3>📖 General Care Instructions</h3>
          <div class="instructions-text">
            {plant.careInstructionsText}
          </div>
        </div>
      {/if}

      <!-- Step-by-step guide -->
      {#if plant.careSteps && plant.careSteps.length > 0}
        <div class="steps-section">
          <h3>👣 Step-by-Step Care Guide</h3>
          <div class="steps-list">
            {#each plant.careSteps as step, idx}
              <div class="step-card">
                <div class="step-header">
                  <span class="step-number">{idx + 1}</span>
                  <div class="step-title-container">
                    <h4>{step.title}</h4>
                    {#if step.durationDays}
                      <span class="duration">⏱️ {step.durationDays} days</span>
                    {/if}
                  </div>
                </div>
                <p class="step-description">{step.description}</p>
                {#if step.videoUrl}
                  {#if embedYoutubeUrl(step.videoUrl)}
                    {@const embedUrl = embedYoutubeUrl(step.videoUrl)}
                    <div class="step-video">
                      <iframe
                        width="100%"
                        height="200"
                        src={embedUrl}
                        title="Step video"
                        frameborder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowfullscreen
                      ></iframe>
                    </div>
                  {:else}
                    <a href={step.videoUrl} target="_blank" rel="noopener noreferrer" class="step-video-link">
                      🎬 View step video
                    </a>
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {/if}

      <!-- Month-by-month care notes -->
      {#if Object.keys(plant.careNotesByMonth).length > 0}
        <div class="monthly-section">
          <h3>📅 Month-by-Month Care</h3>
          <div class="monthly-grid">
            {#each MONTHS as month, idx}
              {@const monthNum = idx + 1}
              {@const notes = plant.careNotesByMonth[monthNum]}
              <div class="month-card" class:has-notes={notes}>
                <div class="month-name">{month.slice(0, 3)}</div>
                {#if notes}
                  <p class="month-notes">{notes}</p>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {/if}

      <!-- Fallback care notes -->
      {#if plant.careNotes && !plant.careInstructionsText}
        <div class="notes-section">
          <h3>📝 Care Notes</h3>
          <p>{plant.careNotes}</p>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .modal-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    padding: 16px;
  }

  .modal-content {
    background: var(--bg);
    border-radius: var(--radius-lg);
    max-width: 700px;
    width: 100%;
    max-height: 90vh;
    overflow-y: auto;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    display: flex;
    flex-direction: column;
  }

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }

  .header-title {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .plant-emoji {
    font-size: 48px;
    flex-shrink: 0;
  }

  .modal-header h2 {
    margin: 0;
    font-size: 24px;
    color: var(--text);
  }

  .subtitle {
    display: block;
    font-size: 13px;
    color: var(--muted);
    margin-top: 4px;
    text-transform: capitalize;
  }

  .close-btn {
    background: none;
    border: none;
    font-size: 24px;
    cursor: pointer;
    color: var(--muted);
    padding: 8px;
    flex-shrink: 0;
    transition: color 0.2s;
  }
  .close-btn:hover {
    color: var(--text);
  }

  .modal-content > div {
    padding: 20px 24px;
  }

  .modal-content > div:not(:last-child) {
    border-bottom: 1px solid var(--line);
  }

  .modal-content h3 {
    margin: 0 0 12px 0;
    font-size: 16px;
    color: var(--text);
  }

  .video-embed {
    border-radius: var(--radius-md);
    overflow: hidden;
    background: #000;
  }

  .video-link {
    display: inline-block;
    padding: 8px 14px;
    background: var(--accent);
    color: white;
    border-radius: var(--radius-md);
    text-decoration: none;
    font-size: 13px;
    transition: background 0.2s;
  }
  .video-link:hover {
    background: var(--accent-strong);
  }

  .instructions-text {
    line-height: 1.6;
    color: var(--text);
    font-size: 14px;
    white-space: pre-wrap;
    word-wrap: break-word;
  }

  .steps-list {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .step-card {
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    padding: 14px;
  }

  .step-header {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 8px;
  }

  .step-number {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    background: var(--accent);
    color: white;
    border-radius: 50%;
    font-weight: 600;
    font-size: 13px;
    flex-shrink: 0;
  }

  .step-title-container {
    flex: 1;
  }

  .step-title-container h4 {
    margin: 0 0 2px 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
  }

  .duration {
    font-size: 12px;
    color: var(--muted);
  }

  .step-description {
    margin: 0;
    font-size: 13px;
    color: var(--text);
    line-height: 1.5;
    margin-bottom: 10px;
  }

  .step-video {
    border-radius: var(--radius-md);
    overflow: hidden;
    background: #000;
    margin-top: 8px;
  }

  .step-video-link {
    display: inline-block;
    padding: 6px 10px;
    background: var(--line);
    color: var(--text);
    border-radius: var(--radius-md);
    text-decoration: none;
    font-size: 12px;
    transition: background 0.2s;
  }
  .step-video-link:hover {
    background: var(--accent);
    color: white;
  }

  .monthly-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));
    gap: 8px;
  }

  .month-card {
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    padding: 10px 8px;
    text-align: center;
    transition: all 0.2s;
  }

  .month-card.has-notes {
    background: color-mix(in srgb, var(--accent) 12%, var(--bg-raised));
    border-color: var(--accent);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--accent) 20%, transparent);
  }

  .month-name {
    font-size: 11px;
    font-weight: 600;
    color: var(--text);
    text-transform: uppercase;
    margin-bottom: 6px;
  }

  .month-notes {
    font-size: 11px;
    color: var(--text);
    margin: 0;
    line-height: 1.4;
    opacity: 0.9;
  }

  .notes-section p {
    margin: 0;
    font-size: 14px;
    color: var(--text);
    line-height: 1.6;
  }

  /* Scrollbar styling */
  .modal-content::-webkit-scrollbar {
    width: 6px;
  }
  .modal-content::-webkit-scrollbar-track {
    background: transparent;
  }
  .modal-content::-webkit-scrollbar-thumb {
    background: var(--accent);
    border-radius: 3px;
  }
</style>
