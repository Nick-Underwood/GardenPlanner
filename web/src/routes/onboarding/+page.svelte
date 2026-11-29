<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { api } from '$lib/api.js';
  import { settingsStore, gardenStore, toast } from '$lib/stores/index.js';
  import { loadInitialStep, getHistory, saveStep, ONBOARDING_STEPS, stepIndex, progressLabel, canGoBack, goBack, totalSteps } from '$lib/onboarding.js';
  import type { Garden, PlantTemplate, Task } from '$lib/types.js';

  let step: string = loadInitialStep();
  let history: string[] = getHistory();
  let gardens: Garden[] = [];
  let tasks: Task[] = [];
  let plantCount = 0;
  let loading = false;

  $: activeGardenId = $settingsStore.activeGardenId;
  $: garden = gardens.find((g) => g.id === activeGardenId);

  onMount(async () => {
    if (step === 'welcome' && history.length > 0 && history.length === 1) {
      // user dismissed a previously-started flow — restore to last visited step
      step = history[history.length - 1] ?? 'welcome';
    }
    loading = true;
    try {
      gardens = await api.gardens.list();
      if (activeGardenId) {
        tasks = await api.tasks.list({ gardenId: activeGardenId, done: false });
        const plants = await api.plants.list();
        plantCount = plants.length;
      }

      // Determine progress
      if (gardens.length === 0) {
        step = 'garden';
      } else if (plantCount === 0) {
        step = 'plants';
      } else if (tasks.length === 0) {
        step = 'map';
      } else {
        step = 'done';
      }
    } catch (error: unknown) {
      toast(`Setup check failed: ${(error as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  });

  async function createGarden() {
    const name = prompt('Garden name:', 'My Garden');
    if (!name) return;

    try {
      const created = await api.gardens.create({ name, locationName: '', usdaZone: 6, gridRows: 4, gridCols: 6 });
      gardens = [...gardens, created];
      settingsStore.setGarden(created.id);
      toast(`${name} created!`, 'success');
      step = 'plants';
    } catch (error: unknown) {
      toast(`Failed to create garden: ${(error as Error).message}`, 'error');
    }
  }

  async function skipStep() {
    const idx = stepIndex(step);
    if (idx >= ONBOARDING_STEPS.length - 1) return;
    const next = ONBOARDING_STEPS[idx + 1];
    history = [...history, step];
    saveStep(next, history);
    step = next;
  }

  function goToPreviousStep() {
    const prev = goBack(step);
    if (prev === step) return;
    saveStep(prev, history);
    step = prev;
  }

  async function completeOnboarding() {
    if (activeGardenId) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('hpOnboardingComplete', 'true');
        }
      } catch {
        // Ignore storage failures and continue onboarding navigation.
      }
      await goto('/today');
    }
  }
</script>

<div class="onboarding-shell">
  {#if loading}
    <div class="onboarding-step">
      <p style="text-align:center;color:var(--text-soft)">Setting up your journey...</p>
    </div>
  {:else}
    <!-- Progress bar -->
    <div class="progress-bar" role="progressbar" aria-valuenow={stepIndex(step) + 1} aria-valuemin="1" aria-valuemax={totalSteps()} aria-label="Onboarding progress">
      <div class="progress-fill" style="width:{((stepIndex(step) + 1) / totalSteps()) * 100}%"></div>
    </div>
    <div class="progress-label">Step {progressLabel(step)}</div>

    {#if canGoBack(step)}
      <button class="btn btn-ghost back-btn" on:click={goToPreviousStep}>← Back</button>
    {/if}

    {#if step === 'welcome'}
    <div class="onboarding-step">
      <div class="onboarding-hero">
        <h1>Welcome to Homestead</h1>
        <p>Your personal garden operations center. Let's get you started in 5 minutes.</p>
      </div>
      <div class="onboarding-actions">
        <button class="btn btn-primary" on:click={() => { history = [step]; saveStep('garden', history); step = 'garden'; }}>Start setup</button>
        <button class="btn btn-ghost" on:click={() => goto('/today')}>Skip for now</button>
      </div>
    </div>

    {:else if step === 'garden'}
    <div class="onboarding-step">
      <div class="step-header">
        <span class="step-badge">1</span>
        <h2>Create your first garden</h2>
        <p>A garden is your main workspace — where you plan crops, map cells, track tasks, and log harvests.</p>
      </div>

      {#if gardens.length > 0}
        <div class="step-content">
          <strong>Your gardens:</strong>
          {#each gardens as g}
            <div class="garden-item">
              <strong>{g.name}</strong>
              <small>{g.gridCols} × {g.gridRows} grid</small>
            </div>
          {/each}
        </div>
      {:else}
        <div class="step-content empty-hint">
          <p>No gardens yet. Create one to begin.</p>
        </div>
      {/if}

      <div class="onboarding-actions">
        <button class="btn btn-primary" on:click={createGarden}>Create a garden</button>
        <button class="btn btn-ghost" on:click={skipStep}>Skip this</button>
      </div>
    </div>

    {:else if step === 'plants'}
    <div class="onboarding-step">
      <div class="step-header">
        <span class="step-badge">2</span>
        <h2>Explore the plant library</h2>
        <p>Browse {plantCount} plants: vegetables, herbs, fruits, and perennials. Mark favorites, check care schedules, and plan seasons.</p>
      </div>

      <div class="step-content">
        <p>The library includes:</p>
        <ul>
          <li>✦ 200+ vegetables and herbs with care guidance</li>
          <li>✦ Frost windows and maturity estimates</li>
          <li>✦ Companion planting charts</li>
          <li>✦ Seasonal care by month</li>
        </ul>
      </div>

      <div class="onboarding-actions">
        <a href="/library" class="btn btn-primary" on:click={() => { history = [...history, step]; saveStep('plants', history); }}>Browse library</a>
        <button class="btn btn-ghost" on:click={skipStep}>Skip</button>
      </div>
    </div>

    {:else if step === 'map'}
    <div class="onboarding-step">
      <div class="step-header">
        <span class="step-badge">3</span>
        <h2>Build your garden map</h2>
        <p>Lay out your beds, paths, shade zones, and irrigation regions on an interactive grid. Use brushes to paint terrain, sun exposure, crop families, and more.</p>
      </div>

      <div class="step-content">
        <p>Map tools:</p>
        <ul>
          <li>◐ Draw organic beds and structures</li>
          <li>◐ Set sun exposure per cell</li>
          <li>◐ Track crop rotation history</li>
          <li>◐ Link irrigation zones</li>
        </ul>
      </div>

      <div class="onboarding-actions">
        <a href="/" class="btn btn-primary" on:click={() => { history = [...history, step]; saveStep('map', history); }}>Open garden map</a>
        <button class="btn btn-ghost" on:click={skipStep}>Skip</button>
      </div>
    </div>

    {:else if step === 'tasks'}
    <div class="onboarding-step">
      <div class="step-header">
        <span class="step-badge">4</span>
        <h2>Capture your first task</h2>
        <p>Create a task to kick off operations. Tasks are your daily focus — water, prune, harvest, plant, fertilize, and build.</p>
      </div>

      <div class="step-content">
        <p>Use Ctrl/Cmd+K from anywhere to open the Command Palette and capture a task in seconds. Or go to Tasks to add more structure.</p>
      </div>

      <div class="onboarding-actions">
        <a href="/tasks" class="btn btn-primary" on:click={() => { history = [...history, step]; saveStep('tasks', history); }}>Create first task</a>
        <button class="btn btn-ghost" on:click={skipStep}>Skip</button>
      </div>
    </div>

    {:else if step === 'done'}
    <div class="onboarding-step">
      <div class="onboarding-hero done">
        <h1>You're all set!</h1>
        <p>Your Homestead operations center is ready. Start with the Today dashboard to see your queue, seasonal care, and recommendations.</p>
      </div>

      <div class="onboarding-actions">
        <button class="btn btn-primary" on:click={completeOnboarding}>Go to Today</button>
        <a href="/" class="btn btn-ghost">Explore the map</a>
      </div>
    </div>
    {/if}
  {/if}
</div>

<style>
  .onboarding-shell {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    padding: 20px;
    background: linear-gradient(135deg, rgba(82, 113, 94, 0.96), rgba(47, 67, 55, 0.96));
  }

  .onboarding-step {
    width: 100%;
    max-width: 620px;
    padding: 40px;
    border-radius: 28px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    background: color-mix(in srgb, var(--bg-raised) 92%, transparent);
    box-shadow: var(--shadow-lg);
    backdrop-filter: blur(12px);
  }

  .onboarding-hero {
    text-align: center;
    margin-bottom: 32px;
  }

  .onboarding-hero h1 {
    font-size: 32px;
    margin-bottom: 12px;
    color: #f5fbf8;
  }

  .onboarding-hero p {
    font-size: 15px;
    color: rgba(245, 251, 248, 0.8);
    line-height: 1.6;
  }

  .onboarding-hero.done {
    margin-bottom: 36px;
  }

  .step-header {
    margin-bottom: 28px;
  }

  .step-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--accent);
    color: #fff;
    font-weight: 700;
    font-size: 16px;
    margin-bottom: 12px;
  }

  .step-header h2 {
    font-size: 24px;
    margin-bottom: 10px;
  }

  .step-header p {
    color: var(--text-soft);
    font-size: 14px;
    line-height: 1.6;
  }

  .step-content {
    margin-bottom: 28px;
    padding: 18px;
    background: rgba(255, 255, 255, 0.04);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.05);
  }

  .step-content p {
    margin: 0 0 10px;
    font-size: 13.5px;
  }

  .step-content ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .step-content li {
    font-size: 13.5px;
    color: var(--text-soft);
  }

  .empty-hint {
    text-align: center;
    color: var(--text-soft);
  }

  .garden-item {
    padding: 10px;
    background: rgba(157, 181, 163, 0.1);
    border-radius: 12px;
    margin: 8px 0;
    border: 1px solid rgba(157, 181, 163, 0.2);
  }

  .garden-item strong {
    display: block;
    margin-bottom: 2px;
  }

  .garden-item small {
    color: var(--text-soft);
    font-size: 12px;
  }

  .onboarding-actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }

  :global(.onboarding-shell .btn) {
    flex: 1;
    min-width: 140px;
  }

  @media (max-width: 520px) {
    .onboarding-step {
      padding: 28px;
    }

    .onboarding-hero h1 {
      font-size: 24px;
    }

    .step-header h2 {
      font-size: 18px;
    }

    :global(.onboarding-shell .btn) {
      min-width: 120px;
    }
  }
</style>
