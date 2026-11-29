<script lang="ts">
  import type { GuideMatrixRow } from '$lib/guides/primitives.js';

  export let rows: GuideMatrixRow[] = [];
</script>

<section class="guide-block" aria-label="Guide matrix">
  <h3>Care matrix</h3>
  <table class="matrix-table">
    <tbody>
      {#each rows as row (row.key)}
        <tr>
          <th scope="row">{row.key}</th>
          <td>{row.value}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  .guide-block { margin-top: 14px; }
  .guide-block h3 { margin: 0 0 8px 0; font-size: 14px; }
  .matrix-table { width: 100%; border-collapse: collapse; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; }
  .matrix-table th,
  .matrix-table td { padding: 8px 10px; font-size: 12px; border-bottom: 1px solid var(--border); text-align: left; }
  .matrix-table th { width: 34%; color: var(--text-soft); font-weight: 600; background: rgba(255, 255, 255, 0.5); }
  .matrix-table tr:last-child th,
  .matrix-table tr:last-child td { border-bottom: 0; }
</style>
