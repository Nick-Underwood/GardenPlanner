<script lang="ts">
  import { createEventDispatcher } from 'svelte';

  // HOMESTEAD-201: modal to create a parcel inside the active homestead.
  export let open = false;
  export let parcelTypes: Array<{ value: string; label: string }> = [
    { value: 'field', label: 'Field' },
    { value: 'garden', label: 'Garden' },
    { value: 'orchard', label: 'Orchard' },
    { value: 'woods', label: 'Woods' },
    { value: 'lawn', label: 'Lawn' },
    { value: 'other', label: 'Other' },
  ];
  // Optional boundary GeoJSON (e.g. from a draw tool) shown read-only.
  export let boundaryGeoJson: string | null = null;
  export let saving = false;

  const dispatch = createEventDispatcher<{
    cancel: void;
    submit: { name: string; parcelType: string; boundaryGeoJson: string | null };
  }>();

  let name = '';
  let parcelType = parcelTypes[0]?.value ?? 'field';

  $: canSubmit = open && name.trim().length > 0 && !saving;

  function onCancel() {
    dispatch('cancel');
  }
  function onSubmit() {
    if (!canSubmit) return;
    dispatch('submit', {
      name: name.trim(),
      parcelType,
      boundaryGeoJson,
    });
  }
</script>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="modal-backdrop" on:click={onCancel}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="modal" role="dialog" aria-modal="true" aria-label="Create parcel" tabindex="-1" on:click|stopPropagation>
      <h3>New parcel</h3>

      <label class="field">
        <span>Name</span>
        <input
          type="text"
          bind:value={name}
          placeholder="e.g. North Field"
          data-testid="parcel-name"
          autocomplete="off"
        />
      </label>

      <label class="field">
        <span>Type</span>
        <select bind:value={parcelType} data-testid="parcel-type">
          {#each parcelTypes as pt}
            <option value={pt.value}>{pt.label}</option>
          {/each}
        </select>
      </label>

      {#if boundaryGeoJson}
        <p class="hint">Boundary: {boundaryGeoJson.length} char GeoJSON attached.</p>
      {:else}
        <p class="hint">No boundary drawn — parcel will be centroid-only until you draw one.</p>
      {/if}

      <div class="actions">
        <button type="button" class="btn ghost" on:click={onCancel} data-testid="parcel-cancel">Cancel</button>
        <button type="button" class="btn accent" on:click={onSubmit} disabled={!canSubmit} data-testid="parcel-save">
          {saving ? 'Saving…' : 'Create parcel'}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }
  .modal {
    background: #1f2a22;
    color: #eaf3ec;
    border: 1px solid rgba(169, 195, 175, 0.4);
    border-radius: 10px;
    padding: 18px 20px;
    width: min(360px, 92vw);
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
  }
  h3 { margin: 0 0 12px; font-size: 16px; }
  .field { display: block; margin-bottom: 12px; }
  .field span { display: block; font-size: 12px; opacity: 0.8; margin-bottom: 4px; }
  .field input, .field select {
    width: 100%;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid rgba(169, 195, 175, 0.35);
    background: #14201a;
    color: #eaf3ec;
    font-size: 14px;
  }
  .hint { font-size: 11px; opacity: 0.7; margin: 4px 0 14px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; }
  .btn { padding: 7px 14px; border-radius: 6px; border: 1px solid transparent; cursor: pointer; font-size: 13px; }
  .btn.ghost { background: transparent; border-color: rgba(169, 195, 175, 0.4); color: #cfe0d4; }
  .btn.accent { background: rgba(127, 168, 137, 0.85); color: #0e1510; font-weight: 600; }
  .btn.accent:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
