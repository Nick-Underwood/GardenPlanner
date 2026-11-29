<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { marked } from 'marked';
  import { api } from '$lib/api.js';
  import IconPicker from '$lib/components/IconPicker.svelte';
  import UiStatePanel from '$lib/components/UiStatePanel.svelte';
  import WidgetPeekModal from '$lib/components/WidgetPeekModal.svelte';
  import { buildGuideTaskPlan, toDateWithOffset, type GuideTemplateMode } from '$lib/guides/templateConversion.js';
  import { toUiState } from '$lib/uiState.js';
  import { settingsStore, toast } from '$lib/stores/index.js';
  import type { Guide } from '$lib/types.js';

  let guides: Guide[] = [];
  let filtered: Guide[] = [];
  let selected: Guide | null = null;
  let query = '';
  let category = '';
  let featuredOnly = false;
  let loading = true;
  let adminMode = false;
  let saving = false;
  let creatingTask = false;
  let creatingPlan = false;
  let peekGuide: Guide | null = null;
  let templateMode: GuideTemplateMode = 'standard';

  $: gardenId = $settingsStore.activeGardenId;

  const emptyForm = {
    id: 0,
    slug: '',
    title: '',
    summary: '',
    category: 'general',
    heroEmoji: '📘',
    tags: '',
    relatedPlantSlugs: '',
    contentMarkdown: '',
    sourceName: '',
    sourceUrl: '',
    isFeatured: false,
  };

  let form = { ...emptyForm };

  const categoryMeta: Record<string, { label: string; emoji: string }> = {
    propagation: { label: 'Propagation', emoji: '🌱' },
    vegetables: { label: 'Vegetables', emoji: '🥕' },
    orchard: { label: 'Orchard', emoji: '🍎' },
    soil: { label: 'Soil', emoji: '🪵' },
    pests: { label: 'Pests', emoji: '🐞' },
    general: { label: 'General', emoji: '📘' },
  };

  const GUIDE_CATEGORY_OPTIONS = Object.entries(categoryMeta);

  const GUIDE_ICON_OPTIONS = ['📘', '🌱', '🥕', '🍎', '🐞', '🪴', '✂️', '💧'];

  onMount(async () => {
    guides = await api.guides.list();
    const requestedSlug = $page.url.searchParams.get('slug');
    selected = guides.find((guide) => guide.slug === requestedSlug) ?? guides[0] ?? null;
    syncFormFromSelected();
    loading = false;
  });

  $: if (!loading) {
    const requestedSlug = $page.url.searchParams.get('slug');
    if (requestedSlug) {
      const matched = guides.find((guide) => guide.slug === requestedSlug);
      if (matched && selected?.id !== matched.id) {
        selected = matched;
      }
    }
  }

  $: categories = Array.from(new Set(guides.map((guide) => guide.category))).sort();

  $: filtered = guides.filter((guide) => {
    if (category && guide.category !== category) return false;
    if (featuredOnly && !guide.isFeatured) return false;
    if (!query) return true;

    const q = query.toLowerCase();
    return (
      guide.title.toLowerCase().includes(q) ||
      guide.summary.toLowerCase().includes(q) ||
      guide.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  });

  $: if (selected && !filtered.some((guide) => guide.slug === selected?.slug)) {
    selected = filtered[0] ?? null;
  }

  $: listState = toUiState(loading, '', filtered.length);

  $: if (!adminMode) {
    syncFormFromSelected();
  }

  function metaFor(categoryName: string) {
    return categoryMeta[categoryName] ?? { label: categoryName, emoji: '📘' };
  }

  function syncFormFromSelected() {
    if (!selected) {
      form = { ...emptyForm };
      return;
    }
    form = {
      id: selected.id,
      slug: selected.slug,
      title: selected.title,
      summary: selected.summary,
      category: selected.category,
      heroEmoji: selected.heroEmoji,
      tags: selected.tags.join(', '),
      relatedPlantSlugs: selected.relatedPlantSlugs.join(', '),
      contentMarkdown: selected.contentMarkdown,
      sourceName: selected.sourceName,
      sourceUrl: selected.sourceUrl,
      isFeatured: selected.isFeatured,
    };
  }

  function newGuideDraft() {
    selected = null;
    form = { ...emptyForm };
    adminMode = true;
  }

  async function refreshGuides(selectId?: number) {
    guides = await api.guides.list();
    if (selectId) {
      selected = guides.find((guide) => guide.id === selectId) ?? selected;
    } else if (!selected) {
      selected = guides[0] ?? null;
    } else {
      selected = guides.find((guide) => guide.id === selected?.id) ?? guides[0] ?? null;
    }
    if (!adminMode) syncFormFromSelected();
  }

  async function saveGuide() {
    if (!form.title.trim()) {
      toast('Guide title is required', 'error');
      return;
    }
    saving = true;
    try {
      const payload = {
        slug: form.slug,
        title: form.title,
        summary: form.summary,
        category: form.category,
        heroEmoji: form.heroEmoji,
        tags: form.tags.split(',').map((item) => item.trim()).filter(Boolean),
        relatedPlantSlugs: form.relatedPlantSlugs.split(',').map((item) => item.trim()).filter(Boolean),
        contentMarkdown: form.contentMarkdown,
        sourceName: form.sourceName,
        sourceUrl: form.sourceUrl,
        isFeatured: form.isFeatured,
      };

      let saved: Guide;
      if (form.id > 0) {
        saved = await api.guides.update(form.id, payload);
        toast('Guide updated', 'success');
      } else {
        saved = await api.guides.create(payload);
        toast('Guide created', 'success');
      }
      selected = saved;
      adminMode = false;
      await refreshGuides(saved.id);
    } catch (error: unknown) {
      toast((error as Error).message, 'error');
    } finally {
      saving = false;
    }
  }

  async function deleteGuide() {
    if (!selected) return;
    if (selected.userId === null) {
      toast('Built-in guides cannot be deleted', 'error');
      return;
    }
    if (!confirm(`Delete guide "${selected.title}"?`)) return;

    saving = true;
    try {
      await api.guides.delete(selected.id);
      toast('Guide deleted', 'success');
      selected = null;
      adminMode = false;
      await refreshGuides();
    } catch (error: unknown) {
      toast((error as Error).message, 'error');
    } finally {
      saving = false;
    }
  }

  async function createTaskFromGuide(guide: Guide) {
    if (!gardenId) {
      toast('Select an active garden first', 'error');
      return;
    }

    creatingTask = true;
    try {
      await api.tasks.create({
        gardenId,
        title: guide.title,
        category: 'other',
        dueDate: new Date().toISOString().slice(0, 10),
        priority: 2,
        notes: guide.summary,
        sourceType: 'guide',
        sourceRef: String(guide.id),
        sourceContextJson: JSON.stringify({ slug: guide.slug, category: guide.category }),
      });
      toast('Task created from guide', 'success');
    } catch (error: unknown) {
      toast((error as Error).message, 'error');
    } finally {
      creatingTask = false;
    }
  }

  async function createTaskPlanFromGuide(guide: Guide) {
    if (!gardenId) {
      toast('Select an active garden first', 'error');
      return;
    }

    creatingPlan = true;
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const drafts = buildGuideTaskPlan(guide, templateMode);
      const payload = drafts.map((draft, index) => ({
        gardenId,
        title: draft.title,
        category: draft.category,
        dueDate: toDateWithOffset(todayKey, draft.dueOffsetDays),
        priority: draft.priority,
        notes: draft.notes,
        sourceType: 'guide' as const,
        sourceRef: String(guide.id),
        sourceContextJson: JSON.stringify({
          slug: guide.slug,
          category: guide.category,
          templateMode,
          step: index + 1,
          stepCount: drafts.length,
        }),
      }));

      await api.tasks.bulkCreate(payload);
      toast(`Created ${payload.length} tasks from guide template`, 'success');
    } catch (error: unknown) {
      toast((error as Error).message, 'error');
    } finally {
      creatingPlan = false;
    }
  }

  function selectGuide(guide: Guide) {
    selected = guide;
    if (!adminMode) syncFormFromSelected();
  }

  function handleGuideRowKeydown(event: KeyboardEvent, guide: Guide) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectGuide(guide);
    }
  }

  function openGuidePeek(guide: Guide) {
    peekGuide = guide;
  }

  function closeGuidePeek() {
    peekGuide = null;
  }
</script>

<div class="page-header">
  <h1>Gardening Guides</h1>
  <div style="display:flex;gap:8px;align-items:center">
    <button class="btn btn-ghost btn-sm" on:click={() => adminMode = !adminMode}>
      {adminMode ? 'Exit editor' : 'Admin editor'}
    </button>
    <button class="btn btn-primary btn-sm" on:click={newGuideDraft}>+ New guide</button>
  </div>
</div>

<div class="guides-layout page-body">
  <aside class="guides-sidebar card">
    <div class="guide-filters">
      <input bind:value={query} placeholder="Search guides, topics, techniques..." />
      <select bind:value={category}>
        <option value="">All categories</option>
        {#each categories as item}
          <option value={item}>{metaFor(item).label}</option>
        {/each}
      </select>
      <label class="featured-toggle">
        <input type="checkbox" bind:checked={featuredOnly} />
        Featured only
      </label>
    </div>

    {#if listState.loading}
      <UiStatePanel kind="loading" title="Loading guides" message="Fetching guide library." />
    {:else if listState.empty}
      <UiStatePanel kind="empty" title="No matching guides" message="Adjust search or category filters." />
    {:else}
      <div class="guide-list">
        {#each filtered as guide (guide.id)}
          <div
            class="guide-row"
            class:is-selected={selected?.id === guide.id}
            role="button"
            tabindex="0"
            on:click={() => selectGuide(guide)}
            on:keydown={(event) => handleGuideRowKeydown(event, guide)}
          >
            <div class="guide-row-top">
              <span class="guide-row-emoji">{guide.heroEmoji}</span>
              <div class="guide-row-title-wrap">
                <strong>{guide.title}</strong>
                <span class="guide-row-category">{metaFor(guide.category).label}</span>
              </div>
              {#if guide.isFeatured}
                <span class="featured-badge">Featured</span>
              {/if}
            </div>
            <p>{guide.summary}</p>
            <div class="tag-row">
              {#each guide.tags.slice(0, 4) as tag}
                <span class="badge">{tag}</span>
              {/each}
            </div>
            <div class="guide-row-actions">
              <button
                class="text-action"
                on:click|stopPropagation={() => openGuidePeek(guide)}
              >
                Peek
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </aside>

  <section class="guide-detail card">
    {#if adminMode}
      <div class="guide-editor">
        <div class="editor-grid">
          <label>
            <span class="label">Title</span>
            <input bind:value={form.title} placeholder="Guide title" />
          </label>
          <label>
            <span class="label">Slug</span>
            <input bind:value={form.slug} placeholder="auto-from-title" />
          </label>
          <label>
            <span class="label">Category</span>
            <select bind:value={form.category}>
              {#each GUIDE_CATEGORY_OPTIONS as [value, meta]}
                <option value={value}>{meta.emoji} {meta.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <IconPicker bind:value={form.heroEmoji} label="Hero icon" options={GUIDE_ICON_OPTIONS} helpText="Choose the guide cover icon." />
          </label>
        </div>

        <label>
          <span class="label">Summary</span>
          <textarea bind:value={form.summary} rows="2"></textarea>
        </label>

        <label>
          <span class="label">Tags (comma separated)</span>
          <input bind:value={form.tags} placeholder="ipm, tomato, pruning" />
        </label>

        <label>
          <span class="label">Related plant slugs (comma separated)</span>
          <input bind:value={form.relatedPlantSlugs} placeholder="tomato, pepper" />
        </label>

        <div class="editor-grid">
          <label>
            <span class="label">Source name</span>
            <input bind:value={form.sourceName} placeholder="University of Minnesota Extension" />
          </label>
          <label>
            <span class="label">Source URL</span>
            <input bind:value={form.sourceUrl} placeholder="https://..." />
          </label>
        </div>

        <label class="featured-toggle" style="margin-top:8px">
          <input type="checkbox" bind:checked={form.isFeatured} />
          Featured guide
        </label>

        <label>
          <span class="label">Markdown content</span>
          <textarea class="md-editor" bind:value={form.contentMarkdown} rows="16"></textarea>
        </label>

        <div class="editor-actions">
          <button class="btn btn-primary btn-sm" on:click={saveGuide} disabled={saving}>
            {saving ? 'Saving...' : 'Save guide'}
          </button>
          <button class="btn btn-ghost btn-sm" on:click={() => { adminMode = false; syncFormFromSelected(); }} disabled={saving}>
            Cancel
          </button>
          {#if selected && selected.userId !== null}
            <button class="btn btn-danger btn-sm" on:click={deleteGuide} disabled={saving}>Delete</button>
          {/if}
          {#if selected && selected.userId === null}
            <span class="text-soft" style="font-size:12px">Built-in guide (read-only)</span>
          {/if}
        </div>
      </div>
    {:else if selected}
      <header class="guide-detail-header">
        <div class="guide-hero">
          <span class="guide-hero-emoji">{selected.heroEmoji}</span>
          <div>
            <h2>{selected.title}</h2>
            <p>{selected.summary}</p>
          </div>
        </div>
        <div class="guide-meta-row">
          <span class="badge">{metaFor(selected.category).emoji} {metaFor(selected.category).label}</span>
          <button class="btn btn-ghost btn-sm" on:click={() => selected && createTaskFromGuide(selected)} disabled={creatingTask}>
            {creatingTask ? 'Creating task...' : 'Create task'}
          </button>
          <label class="template-select">
            <span>Template</span>
            <select bind:value={templateMode}>
              <option value="quick">Quick</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </select>
          </label>
          <button class="btn btn-primary btn-sm" on:click={() => selected && createTaskPlanFromGuide(selected)} disabled={creatingPlan}>
            {creatingPlan ? 'Creating plan...' : 'Create plan'}
          </button>
          {#if selected.sourceName}
            <a class="source-link" href={selected.sourceUrl} target="_blank" rel="noopener noreferrer">
              Source: {selected.sourceName}
            </a>
          {/if}
        </div>
      </header>

      <div class="guide-markdown">{@html marked.parse(selected.contentMarkdown)}</div>

      {#if selected.relatedPlantSlugs.length > 0}
        <footer class="guide-footer">
          <span class="label">Related plants</span>
          <div class="tag-row">
            {#each selected.relatedPlantSlugs as slug}
              <span class="badge">{slug}</span>
            {/each}
          </div>
        </footer>
      {/if}
    {:else}
      <div class="guide-empty">Select a guide to read it.</div>
    {/if}
  </section>
</div>

<WidgetPeekModal
  open={Boolean(peekGuide)}
  title={peekGuide?.title ?? ''}
  subtitle="Guide quick view"
  on:close={closeGuidePeek}
>
  {#if peekGuide}
    <div class="peek-line"><strong>Category</strong><span>{metaFor(peekGuide.category).label}</span></div>
    <div class="peek-line"><strong>Featured</strong><span>{peekGuide.isFeatured ? 'Yes' : 'No'}</span></div>
    <div class="peek-notes">
      <strong>Summary</strong>
      <p>{peekGuide.summary}</p>
    </div>
    {#if peekGuide.tags.length > 0}
      <div class="tag-row" style="margin-top: 8px;">
        {#each peekGuide.tags as tag}
          <span class="badge">{tag}</span>
        {/each}
      </div>
    {/if}
  {/if}
  <div slot="footer">
    {#if peekGuide}
      <button class="btn btn-ghost btn-sm" on:click={closeGuidePeek}>Close</button>
      <button class="btn btn-ghost btn-sm" on:click={() => { if (peekGuide) { selectGuide(peekGuide); closeGuidePeek(); } }}>Open guide</button>
      <button class="btn btn-primary btn-sm" on:click={() => { if (peekGuide) createTaskFromGuide(peekGuide); }} disabled={creatingTask}>
        {creatingTask ? 'Creating task...' : 'Create task'}
      </button>
      <button class="btn btn-primary btn-sm" on:click={() => { if (peekGuide) createTaskPlanFromGuide(peekGuide); }} disabled={creatingPlan}>
        {creatingPlan ? 'Creating plan...' : 'Create plan'}
      </button>
    {/if}
  </div>
</WidgetPeekModal>

<style>
  .guides-layout {
    display: grid;
    grid-template-columns: 360px minmax(0, 1fr);
    gap: 16px;
    min-height: 0;
  }

  .guides-sidebar,
  .guide-detail {
    min-height: 0;
    overflow: hidden;
  }

  .guides-sidebar {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }

  .guide-filters {
    display: grid;
    gap: 8px;
  }

  .featured-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--text-soft);
  }

  .template-select {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-soft);
    font-size: 12px;
  }

  .template-select select {
    min-width: 110px;
  }

  .guide-list {
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .guide-row {
    width: 100%;
    text-align: left;
    border: 1px solid var(--border);
    background: var(--bg-raised);
    border-radius: var(--r2);
    padding: 12px;
    cursor: pointer;
    transition: all var(--transition);
  }

  .guide-row:hover {
    box-shadow: var(--shadow-sm);
    border-color: var(--accent);
  }

  .guide-row.is-selected {
    background: color-mix(in srgb, var(--accent) 14%, var(--bg-raised));
    border-color: var(--accent);
    box-shadow: var(--shadow-sm);
  }

  .guide-row-top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
  }

  .guide-row-emoji,
  .guide-hero-emoji {
    font-size: 30px;
    line-height: 1;
  }

  .guide-row-title-wrap {
    flex: 1;
    min-width: 0;
  }

  .guide-row-title-wrap strong {
    display: block;
    font-size: 14px;
  }

  .guide-row-category {
    font-size: 11px;
    color: var(--text-soft);
  }

  .guide-row p {
    margin: 8px 0 10px;
    color: var(--text-soft);
    font-size: 12.5px;
    line-height: 1.5;
  }

  .guide-row-actions {
    display: flex;
    justify-content: end;
  }

  .text-action {
    color: var(--accent);
    text-decoration: none;
    font-size: 12px;
    font-weight: 700;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
  }

  .peek-line {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px dashed rgba(111, 145, 123, 0.22);
    font-size: 13px;
  }

  .peek-line strong {
    color: var(--text-soft);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .peek-notes {
    margin-top: 6px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid rgba(111, 145, 123, 0.18);
    background: rgba(255, 255, 255, 0.4);
  }

  .peek-notes strong {
    display: block;
    margin-bottom: 6px;
    color: var(--text-soft);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .peek-notes p {
    margin: 0;
    color: var(--text);
  }

  .featured-badge {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 4px 7px;
    border-radius: 999px;
    background: rgba(183, 143, 71, 0.18);
    color: var(--harvest);
  }

  .guide-detail {
    display: flex;
    flex-direction: column;
  }

  .guide-editor {
    padding: 16px 18px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .editor-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .md-editor {
    min-height: 240px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .editor-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .guide-detail-header,
  .guide-footer {
    padding: 18px 22px;
    border-bottom: 1px solid var(--border);
  }

  .guide-footer {
    border-top: 1px solid var(--border);
    border-bottom: none;
  }

  .guide-hero {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }

  .guide-hero h2 {
    font-size: 24px;
    margin-bottom: 6px;
  }

  .guide-hero p {
    color: var(--text-soft);
    max-width: 70ch;
  }

  .guide-meta-row {
    margin-top: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .source-link {
    color: var(--accent-hover);
    text-decoration: none;
    font-size: 12px;
    font-weight: 600;
  }

  .guide-markdown {
    padding: 22px;
    overflow-y: auto;
    line-height: 1.7;
  }

  .guide-markdown :global(h2),
  .guide-markdown :global(h3) {
    margin: 1.2em 0 0.45em;
  }

  .guide-markdown :global(p),
  .guide-markdown :global(ul),
  .guide-markdown :global(ol) {
    margin: 0 0 1em;
  }

  .guide-markdown :global(li) {
    margin-left: 18px;
  }

  .guide-markdown :global(code) {
    background: var(--bg-inset);
    padding: 2px 6px;
    border-radius: 6px;
  }

  .tag-row {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .guide-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 180px;
    color: var(--text-soft);
  }

  @media (max-width: 980px) {
    .guides-layout {
      grid-template-columns: 1fr;
    }

    .guides-sidebar {
      max-height: 45vh;
    }

    .editor-grid {
      grid-template-columns: 1fr;
    }
  }
</style>