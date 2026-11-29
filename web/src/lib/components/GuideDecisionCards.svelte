<script lang="ts">
  import { nextDecisionIndex, type GuideDecisionCard } from '$lib/guides/primitives.js';

  export let cards: GuideDecisionCard[] = [];

  let activeIndex = 0;
  let buttonRefs: Array<HTMLButtonElement | null> = [];

  function onKeydown(event: KeyboardEvent, index: number) {
    const next = nextDecisionIndex(index, event.key, cards.length);
    if (next === index) return;
    event.preventDefault();
    activeIndex = next;
    buttonRefs[next]?.focus();
  }
</script>

<section class="guide-block" aria-label="Guide decision cards">
  <h3>Decision cards</h3>
  <div class="cards-grid" role="list">
    {#each cards as card, index (card.id)}
      <button
        bind:this={buttonRefs[index]}
        class="decision-card"
        class:is-active={activeIndex === index}
        on:focus={() => (activeIndex = index)}
        on:keydown={(e) => onKeydown(e, index)}
        aria-label={`Decision card: ${card.title}`}
        type="button"
      >
        <span class="card-title">{card.title}</span>
        <span class="card-summary">{card.summary}</span>
        <span class="card-reco">{card.recommendation}</span>
      </button>
    {/each}
  </div>
</section>

<style>
  .guide-block { margin-top: 14px; }
  .guide-block h3 { margin: 0 0 8px 0; font-size: 14px; }
  .cards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; }
  .decision-card {
    display: grid;
    gap: 5px;
    text-align: left;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--bg-raised);
    padding: 10px;
    cursor: pointer;
  }
  .decision-card:focus-visible,
  .decision-card.is-active {
    outline: 2px solid rgba(63, 123, 74, 0.45);
    border-color: rgba(63, 123, 74, 0.45);
  }
  .card-title { font-size: 12px; font-weight: 700; }
  .card-summary { font-size: 12px; color: var(--text-soft); }
  .card-reco { font-size: 12px; }
</style>
