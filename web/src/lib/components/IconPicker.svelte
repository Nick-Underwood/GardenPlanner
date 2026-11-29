<script lang="ts">
  export let value = '';
  export let options: string[] = [];
  export let label = 'Icon';
  export let helpText = 'Choose an icon or type a custom one.';

  function selectIcon(icon: string) {
    value = icon;
  }
</script>

<div class="icon-picker">
  <div class="picker-header">
    <span class="label">{label}</span>
    <span class="text-soft">{helpText}</span>
  </div>

  <div class="picker-grid" role="list" aria-label={label}>
    {#each options as icon}
      <button
        type="button"
        class:selected={value === icon}
        aria-pressed={value === icon}
        on:click={() => selectIcon(icon)}
      >
        {icon}
      </button>
    {/each}
  </div>

  <input bind:value placeholder="Custom icon" maxlength="8" aria-label={`Custom ${label.toLowerCase()}`} />
</div>

<style>
  .icon-picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .picker-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .picker-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(42px, 1fr));
    gap: 6px;
  }

  .picker-grid button {
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    background: var(--bg-raised);
    min-height: 42px;
    font-size: 20px;
    cursor: pointer;
    transition: all var(--transition);
    box-shadow: var(--shadow-xs);
  }

  .picker-grid button:hover {
    transform: translateY(-1px);
    box-shadow: var(--shadow-sm);
  }

  .picker-grid button.selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(74,124,50,0.12), var(--shadow-sm);
  }

  .text-soft {
    font-size: 12px;
    color: var(--text-soft);
  }
</style>