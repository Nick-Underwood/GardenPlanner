<script lang="ts">
  export let count: number = 3;
  export let animated: boolean = true;
</script>

<div class="skeleton-list" aria-busy="true" aria-label="Loading content">
  {#each Array.from({ length: count }) as _, i}
    <div class="skeleton-card" class:animated>
      <div class="skeleton-row">
        <div class="skeleton-avatar"></div>
        <div class="skeleton-lines">
          <div class="skeleton-line skeleton-line--title"></div>
          <div class="skeleton-line skeleton-line--sub"></div>
        </div>
      </div>
    </div>
  {/each}
</div>

<style>
  .skeleton-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .skeleton-card {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid transparent;
  }

  .skeleton-row {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
  }

  .skeleton-avatar {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bg-inset);
    flex-shrink: 0;
  }

  .skeleton-lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .skeleton-line {
    height: 12px;
    border-radius: 4px;
    background: var(--bg-inset);
  }

  .skeleton-line--title {
    width: 60%;
  }

  .skeleton-line--sub {
    width: 40%;
  }

  /* Shimmer animation */
  .animated .skeleton-avatar,
  .animated .skeleton-line {
    background: linear-gradient(
      90deg,
      var(--bg-inset) 25%,
      rgba(255, 255, 255, 0.08) 50%,
      var(--bg-inset) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.5s ease-in-out infinite;
  }

  @keyframes shimmer {
    0%   { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .animated .skeleton-avatar,
    .animated .skeleton-line {
      animation: none;
    }
  }
</style>
