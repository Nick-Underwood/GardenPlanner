<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { settingsStore, toastStore, gardenStore, toast, dismiss, dismissAll } from '$lib/stores/index.js';
  import { undoLast } from '$lib/stores/undo.js';
  import { SHORTCUTS } from '$lib/shortcuts.js';
  import { api } from '$lib/api.js';
  import { buildMapCommandItems } from '$lib/paletteMapActions.js';
  import { buildAppCommandItems } from '$lib/paletteAppActions.js';
  import { isFeatureEnabled, type FeatureFlag } from '$lib/featureFlags.js';
  import type { Garden, TaskCategory } from '$lib/types.js';

  let gardens: Garden[] = [];
  let gardenLoading = false;
  let sidebarOpen = false;
  let navQuery = '';
  let navSearchEl: HTMLInputElement | null = null;
  let sectionOpen: Record<string, boolean> = {};
  let commandOpen = false;
  let commandMode: 'actions' | 'task' = 'actions';
  let commandQuery = '';
  let selectedCommandIndex = 0;
  let commandSubmitting = false;
  let commandCardEl: HTMLDivElement | null = null;
  let commandInputEl: HTMLInputElement | null = null;
  let shortcutSheetOpen = false;
  let toastTimers: Record<number, number> = {};
  let isOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;

  let commandTask = {
    title: '',
    category: 'other' as TaskCategory,
    dueDate: '',
    priority: 2 as 1 | 2 | 3,
    notes: '',
  };

  type CommandItem = {
    id: string;
    label: string;
    detail: string;
    run: () => void | Promise<void>;
  };

  const navItems: Array<{ href: string; icon: string; label: string; section: string; flag?: FeatureFlag }> = [
    { href: '/today',        icon: '◉',  label: 'Today',        section: 'Planning' },
    { href: '/inbox',        icon: '⨭',  label: 'Inbox',        section: 'Planning' },
    { href: '/',             icon: '⊞',  label: 'Map',          section: 'Planning' },
    { href: '/library',      icon: '✦',  label: 'Plants',       section: 'Planning' },
    { href: '/guides',       icon: '≡',  label: 'Guides',       section: 'Planning' },
    { href: '/calendar',     icon: '⊟',  label: 'Calendar',     section: 'Planning' },
    { href: '/succession',   icon: '↻',  label: 'Succession',   section: 'Planning' },
    { href: '/rotation',     icon: '↺',  label: 'Rotation',     section: 'Planning' },
    { href: '/tasks',        icon: '✓',  label: 'Tasks',        section: 'Operations' },
    { href: '/irrigation',   icon: '◌',  label: 'Irrigation',   section: 'Operations' },
    { href: '/lawn',         icon: '▬',  label: 'Lawn',         section: 'Operations' },
    { href: '/harvest',      icon: '◆',  label: 'Harvest',      section: 'Operations' },
    { href: '/care',         icon: '✂',  label: 'Care',         section: 'Operations' },
    { href: '/seeds',        icon: '◦',  label: 'Seeds',        section: 'Operations' },
    { href: '/varieties',    icon: '◇',  label: 'Varieties',    section: 'Operations' },
    { href: '/observations', icon: '◈',  label: 'Journal',      section: 'Records' },
    // ARCHIVED per FEATURE_FREEZE.md  livestock/beekeeping/preservation/equipment soft-deleted (pages kept on disk):
    // { href: '/livestock',    icon: '⬡',  label: 'Livestock',    section: 'Homestead', flag: 'homestead.livestock' as FeatureFlag },
    // { href: '/beekeeping',   icon: '⬡',  label: 'Beekeeping',   section: 'Homestead', flag: 'homestead.beekeeping' as FeatureFlag },
    // { href: '/preservation', icon: '○',  label: 'Preservation', section: 'Homestead', flag: 'homestead.preservation' as FeatureFlag },
    // { href: '/equipment',     icon: '⊕',  label: 'Equipment',     section: 'Homestead', flag: 'homestead.equipment' as FeatureFlag },
    { href: '/home-assistant', icon: '⌂',  label: 'Home Assistant', section: 'System' },
    { href: '/settings',     icon: '⚙',  label: 'Settings',     section: 'System' },
  ];

  const visibleNavItems = navItems.filter((item) => !item.flag || isFeatureEnabled(item.flag));

  const dockNav = visibleNavItems.filter((item) =>
    ['/today', '/', '/tasks', '/care', '/guides'].includes(item.href)
  );

  const allSections = Array.from(new Set(visibleNavItems.map((item) => item.section)));

  const quickCommandItems: CommandItem[] = [
    {
      id: 'quick-task',
      label: 'Capture quick task',
      detail: 'Create a task instantly without leaving your current screen',
      run: () => {
        commandMode = 'task';
      },
    },
    {
      id: 'toggle-theme',
      label: 'Toggle theme',
      detail: 'Switch between light and dark mode',
      run: () => toggleTheme(),
    },
    {
      id: 'open-nav',
      label: 'Open sidebar navigation',
      detail: 'Focus module search in the sidebar',
      run: () => {
        sidebarOpen = true;
        navSearchEl?.focus();
      },
    },
    // MAP-303: map actions extracted to $lib/paletteMapActions for unit testing.
    ...buildMapCommandItems(goto),
    // M3: app-level commands (create plant, set reminder, jump to garden)
    ...buildAppCommandItems(goto),
  ];

  $: filteredNavItems = visibleNavItems.filter((item) => {
    if (!navQuery.trim()) return true;
    const q = navQuery.toLowerCase();
    return item.label.toLowerCase().includes(q) || item.section.toLowerCase().includes(q);
  });

  $: navSections = Array.from(new Set(filteredNavItems.map((item) => item.section)));
  $: activeNavItem = visibleNavItems.find((item) => isActive(item.href)) ?? visibleNavItems[0];
  $: navCommandItems = visibleNavItems.map((item) => ({
    id: `nav-${item.href}`,
    label: `Go to ${item.label}`,
    detail: `${item.section} module`,
    run: () => goto(item.href),
  }));
  $: commandItems = [...quickCommandItems, ...navCommandItems];
  $: filteredCommandItems = commandItems.filter((item) => {
    if (!commandQuery.trim()) return true;
    const q = commandQuery.toLowerCase();
    return item.label.toLowerCase().includes(q) || item.detail.toLowerCase().includes(q);
  });
  $: if (selectedCommandIndex > filteredCommandItems.length - 1) {
    selectedCommandIndex = Math.max(filteredCommandItems.length - 1, 0);
  }
  $: if (activeNavItem && sectionOpen[activeNavItem.section] === false) {
    sectionOpen = { ...sectionOpen, [activeNavItem.section]: true };
  }

  onMount(() => {
    (async () => {
      gardenLoading = true;
      try {
        gardens = await api.gardens.list();
        if (!$settingsStore.activeGardenId && gardens.length > 0) {
          settingsStore.setGarden(gardens[0].id);
        }

        // Check onboarding status
        try {
          if (typeof localStorage !== 'undefined') {
            const onboardingComplete = localStorage.getItem('hpOnboardingComplete') === 'true';
            const hasGarden = gardens.length > 0;
            if (!onboardingComplete && !hasGarden && !$page.url.pathname.startsWith('/onboarding')) {
              goto('/onboarding');
            }
          }
        } catch {
          // Ignore storage access failures and continue rendering.
        }
      } catch (e) {
        console.warn('Could not load gardens:', e);
      } finally {
        gardenLoading = false;
      }
    })();

    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem('hpNavSections');
        if (stored) {
          try {
            sectionOpen = { ...Object.fromEntries(allSections.map((section) => [section, true])), ...JSON.parse(stored) };
          } catch {
            sectionOpen = Object.fromEntries(allSections.map((section) => [section, true]));
          }
        } else {
          sectionOpen = Object.fromEntries(allSections.map((section) => [section, true]));
        }
      }
    } catch {
      sectionOpen = Object.fromEntries(allSections.map((section) => [section, true]));
    }

    const onShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable = !!target && (target.matches('input, textarea, select, [contenteditable="true"]') || target.closest('[contenteditable="true"]'));

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openCommandPalette('actions');
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        sidebarOpen = true;
        navSearchEl?.focus();
        return;
      }

      // Ctrl/Cmd+Z — global undo
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        void undoLast().then((did) => {
          if (did) toast('Undone', 'info', 1500);
        });
        return;
      }

      // `?` — open keyboard shortcut cheat sheet (global, not while editing)
      if (event.key === '?' && !isEditable) {
        event.preventDefault();
        shortcutSheetOpen = !shortcutSheetOpen;
        return;
      }

      // Contextual single-key shortcuts (guarded against form fields)
      if (!isEditable && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const path = $page.url.pathname;
        switch (event.key.toLowerCase()) {
          case 'n':
            event.preventDefault();
            if (path.startsWith('/library')) {
              window.dispatchEvent(new CustomEvent('gp:create-plant'));
            } else {
              window.dispatchEvent(new CustomEvent('gp:new-task'));
            }
            return;
          case 't':
            event.preventDefault();
            window.dispatchEvent(new CustomEvent('gp:new-task'));
            return;
          case 'g':
            event.preventDefault();
            goto('/');
            return;
          case 'l':
            if (path.startsWith('/library')) {
              event.preventDefault();
              window.dispatchEvent(new CustomEvent('gp:focus-search'));
            }
            return;
        }
      }

      if (commandOpen) {
        if (event.key === 'Tab' && commandCardEl) {
          const focusable = Array.from(
            commandCardEl.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          );

          if (focusable.length > 0) {
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement as HTMLElement | null;

            if (!event.shiftKey && active === last) {
              event.preventDefault();
              first.focus();
              return;
            }

            if (event.shiftKey && active === first) {
              event.preventDefault();
              last.focus();
              return;
            }
          }
        }

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (filteredCommandItems.length > 0) {
            selectedCommandIndex = (selectedCommandIndex + 1) % filteredCommandItems.length;
          }
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (filteredCommandItems.length > 0) {
            selectedCommandIndex = (selectedCommandIndex - 1 + filteredCommandItems.length) % filteredCommandItems.length;
          }
          return;
        }
        if (event.key === 'Enter' && commandMode === 'actions') {
          event.preventDefault();
          const selected = filteredCommandItems[selectedCommandIndex];
          if (selected) {
            runCommand(selected);
          }
          return;
        }
      }

      if (event.key === 'Escape') {
        if (commandOpen) {
          closeCommandPalette();
        } else {
          sidebarOpen = false;
        }
      }
    };

    const onResize = () => {
      if (window.innerWidth > 980) sidebarOpen = false;
    };

    // M4: register the offline-first service worker (SHTF: app works with zero network).
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js').catch(() => {
        /* registration is best-effort; app still works online */
      });
    }

    window.addEventListener('keydown', onShortcut);
    window.addEventListener('resize', onResize);
    const onOnline = () => { isOffline = false; };
    const onOffline = () => { isOffline = true; toast('You are offline — cached data is shown', 'warning', 4000); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('keydown', onShortcut);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  });

  onDestroy(() => {
    sidebarOpen = false;
    // Clear all pending toast timers on destroy
    Object.values(toastTimers).forEach(clearTimeout);
  });

  function pauseToast(id: number): void {
    if (toastTimers[id]) {
      clearTimeout(toastTimers[id]);
      delete toastTimers[id];
    }
  }

  function resumeToast(id: number): void {
    // Re-schedule dismissal after 3 seconds on mouse leave
    toastTimers[id] = window.setTimeout(() => dismiss(id), 3000);
  }

  function isActive(href: string) {
    if (href === '/') return $page.url.pathname === '/';
    return $page.url.pathname.startsWith(href);
  }

  function onNavClick() {
    if (typeof window !== 'undefined' && window.innerWidth <= 980) {
      sidebarOpen = false;
    }
  }

  function toggleTheme() {
    settingsStore.setTheme($settingsStore.theme === 'light' ? 'dark' : 'light');
  }

  function openCommandPalette(mode: 'actions' | 'task' = 'actions') {
    commandMode = mode;
    commandOpen = true;
    commandQuery = '';
    selectedCommandIndex = 0;
    void tick().then(() => {
      if (mode === 'actions') {
        commandInputEl?.focus();
      } else {
        commandCardEl?.focus();
      }
    });
  }

  function closeCommandPalette() {
    commandOpen = false;
    commandMode = 'actions';
    commandQuery = '';
    selectedCommandIndex = 0;
  }

  async function runCommand(item: CommandItem) {
    await item.run();
    if (commandMode === 'actions') {
      closeCommandPalette();
    }
  }

  async function submitCommandTask() {
    if (!$settingsStore.activeGardenId || !commandTask.title.trim()) return;
    commandSubmitting = true;
    try {
      await api.tasks.create({
        gardenId: $settingsStore.activeGardenId,
        title: commandTask.title.trim(),
        category: commandTask.category,
        dueDate: commandTask.dueDate || null,
        priority: commandTask.priority,
        notes: commandTask.notes.trim(),
        sourceType: 'manual',
        sourceRef: '',
        sourceContextJson: '{}',
      });
      toast('Quick task captured', 'success');
      commandTask = { title: '', category: 'other', dueDate: '', priority: 2, notes: '' };
      closeCommandPalette();
    } catch (error: unknown) {
      toast(`Failed to capture task: ${(error as Error).message}`, 'error');
    } finally {
      commandSubmitting = false;
    }
  }

  function toggleSection(section: string) {
    sectionOpen = { ...sectionOpen, [section]: !(sectionOpen[section] ?? true) };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('hpNavSections', JSON.stringify(sectionOpen));
      }
    } catch {
      // Ignore storage write failures.
    }
  }
</script>

<div class="app-shell" data-theme={$settingsStore.theme}>
  <button class="mobile-menu-btn" on:click={() => sidebarOpen = true} aria-label="Open navigation">☰</button>
  <button class="sidebar-backdrop" class:is-visible={sidebarOpen} on:click={() => sidebarOpen = false} aria-label="Close navigation"></button>

  <!-- ── Sidebar navigation ─────────────────────────────────────────────── -->
  <nav class="sidebar" class:is-open={sidebarOpen} aria-label="Main navigation">
    <div class="sidebar-brand">
      <a href="/" class="sidebar-home-link" on:click={onNavClick} aria-label="Go to home map">
        <svg viewBox="0 0 32 32" class="brand-icon" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="var(--accent)"/>
          <text x="16" y="21" text-anchor="middle" font-size="14" fill="#f5faf6">◈</text>
        </svg>
        <span class="brand-name">Garden Planner</span>
      </a>
      <button class="sidebar-theme-btn" on:click={toggleTheme} title="Toggle theme">
        {$settingsStore.theme === 'light' ? '◐' : '◑'}
      </button>
    </div>

    <div class="nav-search-wrap">
      <input bind:this={navSearchEl} bind:value={navQuery} placeholder="Find module... (Ctrl/Cmd+K)" aria-label="Search navigation" />
    </div>

    <!-- Garden switcher -->
    {#if gardens.length > 0}
      <div class="garden-switcher">
        <select
          value={$settingsStore.activeGardenId}
          on:change={e => settingsStore.setGarden(parseInt((e.target as HTMLSelectElement).value))}
          aria-label="Active garden"
        >
          {#each gardens as g}
            <option value={g.id}>{g.name}</option>
          {/each}
        </select>
      </div>
    {/if}

    <ul class="nav-list" role="list">
      {#if filteredNavItems.length === 0}
        <li class="nav-empty">No matching modules</li>
      {:else}
        {#each navSections as section}
          {@const sectionItems = filteredNavItems.filter((item) => item.section === section)}
          <li>
            <button class="nav-section-btn" on:click={() => toggleSection(section)} aria-expanded={navQuery.trim() ? true : (sectionOpen[section] ?? true)}>
              <span class="nav-section-title">{section}</span>
              <span class="nav-section-meta">
                <span class="nav-section-chevron" class:is-collapsed={!navQuery.trim() && !(sectionOpen[section] ?? true)}>⌃</span>
              </span>
            </button>
          </li>
          {#if navQuery.trim() || (sectionOpen[section] ?? true)}
            {#each sectionItems as item}
              <li>
                <a
                  href={item.href}
                  class="nav-item"
                  class:is-active={isActive(item.href)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  on:click={onNavClick}
                >
                  <span class="nav-icon" aria-hidden="true">{item.icon}</span>
                  <span class="nav-label">{item.label}</span>
                </a>
              </li>
            {/each}
          {/if}
        {/each}
      {/if}
    </ul>
  </nav>

  <!-- ── Main content ────────────────────────────────────────────────────── -->
  <main class="main-content">
    <header class="shell-header">
      <div class="shell-header-left">
        <span class="shell-eyebrow">{$gardenStore.garden?.name ?? 'Garden Planner'}</span>
        <strong>{activeNavItem.label}</strong>
      </div>
      <div class="shell-header-right">
        {#if isOffline}
          <span class="offline-badge" title="No network connection — showing cached data">⚠ Offline</span>
        {/if}
        <button class="command-pill" on:click={() => openCommandPalette('actions')} title="Command palette (Ctrl/Cmd+K)">
          ⌘K
        </button>
        <button class="theme-pill" on:click={toggleTheme} title="Toggle theme">
          {$settingsStore.theme === 'light' ? '◐' : '◑'}
        </button>
      </div>
    </header>
    <slot />
  </main>

  <nav class="mobile-dock" aria-label="Quick navigation">
    {#each dockNav as item}
      <a href={item.href} class="dock-item" class:is-active={isActive(item.href)} on:click={onNavClick}>
        <span>{item.icon}</span>
        <small>{item.label}</small>
      </a>
    {/each}
  </nav>

  {#if commandOpen}
    <div class="command-overlay" role="presentation">
      <button class="command-backdrop" on:click={closeCommandPalette} aria-label="Close command palette"></button>
      <div bind:this={commandCardEl} class="command-card" role="dialog" aria-modal="true" tabindex="-1" aria-label="Command palette">
        <div class="command-header">
          <strong>{commandMode === 'actions' ? 'Command Palette' : 'Quick Task Capture'}</strong>
          <button class="command-close" on:click={closeCommandPalette} aria-label="Close command palette">×</button>
        </div>

        {#if commandMode === 'actions'}
          <input
            bind:this={commandInputEl}
            bind:value={commandQuery}
            class="command-input"
            placeholder="Type to find commands, modules, and shortcuts..."
            aria-label="Command search"
          />
          <div class="command-results" role="listbox" aria-label="Command results">
            {#if filteredCommandItems.length === 0}
              <div class="command-empty">No matching commands</div>
            {:else}
              {#each filteredCommandItems as item, index (item.id)}
                <button
                  class="command-item"
                  class:is-selected={index === selectedCommandIndex}
                  on:mouseenter={() => selectedCommandIndex = index}
                  on:click={() => runCommand(item)}
                >
                  <span class="command-label">{item.label}</span>
                  <small>{item.detail}</small>
                </button>
              {/each}
            {/if}
          </div>
          <div class="command-footer">Use ↑ ↓ and Enter. Press Ctrl/Cmd+B for sidebar search.</div>
        {:else}
          <div class="command-task-grid">
            <div>
              <span class="label">Task title</span>
              <input bind:value={commandTask.title} placeholder="E.g. Inspect drip emitters" />
            </div>
            <div class="command-task-row">
              <div>
                <span class="label">Category</span>
                <select bind:value={commandTask.category}>
                  <option value="water">Water</option>
                  <option value="fertilize">Fertilize</option>
                  <option value="prune">Prune</option>
                  <option value="harvest">Harvest</option>
                  <option value="spray">Spray</option>
                  <option value="plant">Plant</option>
                  <option value="build">Build</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <span class="label">Priority</span>
                <select bind:value={commandTask.priority}>
                  <option value={1}>High</option>
                  <option value={2}>Normal</option>
                  <option value={3}>Low</option>
                </select>
              </div>
              <div>
                <span class="label">Due date</span>
                <input type="date" bind:value={commandTask.dueDate} />
              </div>
            </div>
            <div>
              <span class="label">Notes</span>
              <textarea rows="3" bind:value={commandTask.notes} placeholder="Context, checklist, parts needed..."></textarea>
            </div>
          </div>
          <div class="command-actions">
            <button class="btn btn-ghost" on:click={() => commandMode = 'actions'}>Back</button>
            <button class="btn btn-primary" on:click={submitCommandTask} disabled={commandSubmitting || !$settingsStore.activeGardenId || !commandTask.title.trim()}>
              {commandSubmitting ? 'Saving...' : 'Capture task'}
            </button>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- ── Toast notifications ───────────────────────────────────────────── -->
  <div class="toast-container" aria-live="polite" aria-atomic="false">
    {#each $toastStore as t (t.id)}
      <div class="toast toast-{t.type}" role="status" on:mouseenter={() => pauseToast(t.id)} on:mouseleave={() => resumeToast(t.id)}>
        <span class="toast-msg">{t.message}</span>
        {#if t.undoAction}
          <button class="toast-undo" on:click={() => { t.undoAction?.(); dismiss(t.id); }}>{t.undoLabel}</button>
        {/if}
        <button class="toast-dismiss" on:click={() => dismiss(t.id)} aria-label="Dismiss notification">✕</button>
      </div>
    {/each}
  </div>

  <!-- ── Keyboard shortcut cheat sheet ───────────────────────────────── -->
  {#if shortcutSheetOpen}
    <div class="shortcut-overlay" role="presentation">
      <button class="shortcut-backdrop" on:click={() => (shortcutSheetOpen = false)} aria-label="Close shortcuts"></button>
      <div class="shortcut-card" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div class="shortcut-header">
          <strong>Keyboard Shortcuts</strong>
          <button class="shortcut-close" on:click={() => (shortcutSheetOpen = false)} aria-label="Close">×</button>
        </div>
        <div class="shortcut-grid">
          {#each SHORTCUTS as s (s.key + s.context)}
            <div class="shortcut-row">
              <kbd class="shortcut-key">{s.label}</kbd>
              <span class="shortcut-desc">{s.description}</span>
              <span class="shortcut-ctx">{s.context === 'global' ? 'All' : s.context}</span>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  /* ── Design tokens ─────────────────────────────────────────────────────── */
  :global(:root) {
    /* Sage-forward palette */
    --soil:      #203128;
    --bark:      #36493d;
    --clay:      #cfdbd2;
    --parchment: #eef4ef;
    --paper:     #f7faf7;
    --leaf:      #3c6851;
    --moss:      #6f917b;
    --sage:      #9db5a3;
    --sky:       #7d99a2;
    --water:     #8fb1bb;
    --harvest:   #b59a67;
    --sun:       #d5c095;
    --stone:     #9aa79e;
    --slate:     #66766d;

    /* Semantic */
    --accent:       var(--moss);
    --accent-hover: #5e7d69;
    --accent-lit:   var(--sage);
    --bg:           var(--parchment);
    --bg-raised:    rgba(248, 251, 248, 0.9);
    --bg-inset:     #e5ede6;
    --text:         #25372d;
    --text-soft:    #64756b;
    --text-secondary: var(--text-soft);
    --border:       rgba(37,55,45,0.1);
    --border-strong: rgba(37,55,45,0.16);
    --panel-tint:   rgba(157, 181, 163, 0.14);
    --panel-glow:   rgba(213, 192, 149, 0.12);

    /* Status */
    --alert-rose: rgba(214, 48, 49, 0.92);
    --danger:  #d63031;
    --warning: #d4a832;
    --ok:      var(--sage);

    /* Typography */
    --font-display: 'Aptos', 'Calibri', 'Segoe UI', Arial, sans-serif;
    --font-ui: 'Aptos', 'Calibri', 'Segoe UI', Arial, sans-serif;

    /* Radii */
    --r:  8px;
    --r2: 10px;
    --r3: 12px;
    --r4: 16px;

    /* Shadows — layered for realism */
    --shadow-xs: 0 1px 2px rgba(16,34,24,0.05);
    --shadow-sm: 0 2px 5px rgba(16,34,24,0.06), 0 1px 2px rgba(16,34,24,0.04);
    --shadow-md: 0 6px 16px rgba(16,34,24,0.08), 0 2px 5px rgba(16,34,24,0.05);
    --shadow-lg: 0 12px 28px rgba(16,34,24,0.12), 0 4px 10px rgba(16,34,24,0.07);

    /* Motion */
    --ease: cubic-bezier(0.4, 0, 0.2, 1);
    --transition: 0.18s var(--ease);

    /* Sidebar */
    --sidebar-w: 220px;
    --sidebar-w-collapsed: 60px;
  }

  :global([data-theme="dark"]) {
    --bg:           #161e19;
    --bg-raised:    rgba(31, 42, 35, 0.9);
    --bg-inset:     #1a241e;
    --text:         #dbe7de;
    --text-soft:    #a0b2a5;
    --text-secondary: var(--text-soft);
    --border:       rgba(255,255,255,0.08);
    --border-strong: rgba(255,255,255,0.14);
    --parchment:    #161e19;
    --paper:        #202b24;
    --accent:       var(--sage);
    --accent-hover: #86a893;
    --accent-lit:   #b4c7b9;
    --panel-tint:   rgba(157, 181, 163, 0.12);
    --panel-glow:   rgba(213, 192, 149, 0.08);
    --shadow-xs:    0 1px 2px rgba(0,0,0,0.2);
    --shadow-sm:    0 1px 3px rgba(0,0,0,0.25), 0 1px 2px rgba(0,0,0,0.15);
    --shadow-md:    0 4px 12px rgba(0,0,0,0.3), 0 1px 3px rgba(0,0,0,0.2);
    --shadow-lg:    0 12px 32px rgba(0,0,0,0.35), 0 4px 8px rgba(0,0,0,0.2);
  }

  /* ── Global resets ──────────────────────────────────────────────────────── */
  :global(*), :global(*::before), :global(*::after) { box-sizing: border-box; margin: 0; padding: 0; }

  :global(body) {
    font-family: var(--font-ui);
    background:
      radial-gradient(circle at 0% 0%, rgba(157,181,163,0.22), transparent 30%),
      radial-gradient(circle at 100% 0%, rgba(213,192,149,0.12), transparent 26%),
      linear-gradient(180deg, #f2f7f2 0%, #ebf1eb 48%, #e6ede7 100%);
    color: var(--text);
    line-height: 1.55;
    font-size: 14px;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  :global([data-theme="dark"] body) {
    background:
      radial-gradient(circle at 0% 0%, rgba(157,181,163,0.16), transparent 32%),
      radial-gradient(circle at 100% 0%, rgba(213,192,149,0.08), transparent 24%),
      linear-gradient(180deg, #101713 0%, #141c17 38%, #19221c 100%);
  }

  :global(h1), :global(h2), :global(h3), :global(h4), :global(h5) {
    font-family: var(--font-display);
    font-weight: 600;
    line-height: 1.2;
    color: var(--text);
    letter-spacing: -0.005em;
  }
  :global([data-theme="dark"] h1),
  :global([data-theme="dark"] h2),
  :global([data-theme="dark"] h3) { color: var(--text); }

  :global(button) {
    font-family: var(--font-ui);
    cursor: pointer;
    border: none;
    background: none;
  }

  :global(input), :global(select), :global(textarea) {
    font-family: var(--font-ui);
    font-size: 13.5px;
    color: var(--text);
    background: var(--bg-raised);
    border: 1px solid var(--border-strong);
    border-radius: var(--r);
    padding: 8px 12px;
    outline: none;
    transition: border-color var(--transition), box-shadow var(--transition);
    caret-color: transparent;
  }
  :global(input:focus), :global(select:focus), :global(textarea:focus) {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(74,124,50,0.12);
  }

  :global(input[type="text"]),
  :global(input[type="search"]),
  :global(input[type="email"]),
  :global(input[type="password"]),
  :global(input[type="tel"]),
  :global(input[type="url"]),
  :global(textarea),
  :global([contenteditable="true"]) {
    caret-color: auto;
  }

  /* ── Custom scrollbar ──────────────────────────────────────────────────── */
  :global(::-webkit-scrollbar) { width: 6px; height: 6px; }
  :global(::-webkit-scrollbar-track) { background: transparent; }
  :global(::-webkit-scrollbar-thumb) { background: rgba(0,0,0,0.12); border-radius: 3px; }
  :global(::-webkit-scrollbar-thumb:hover) { background: rgba(0,0,0,0.2); }

  /* ── Buttons ───────────────────────────────────────────────────────────── */
  :global(.btn) {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    border-radius: var(--r2);
    font-size: 13px;
    font-weight: 600;
    font-family: var(--font-ui);
    letter-spacing: 0.01em;
    transition: all var(--transition);
    cursor: pointer;
    border: 1px solid transparent;
    white-space: nowrap;
  }
  :global(.btn:active) { transform: scale(0.97); }

  :global(.btn-primary) {
    background: var(--accent);
    color: #fff;
    box-shadow: var(--shadow-sm), inset 0 1px 0 rgba(255,255,255,0.12);
  }
  :global(.btn-primary:hover) {
    background: var(--accent-hover);
    box-shadow: var(--shadow-md), inset 0 1px 0 rgba(255,255,255,0.12);
  }

  :global(.btn-primary:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  :global(.btn-ghost) {
    background: var(--bg-raised);
    border-color: var(--border-strong);
    color: var(--text);
    box-shadow: var(--shadow-xs);
  }
  :global(.btn-ghost:hover) {
    background: var(--paper);
    box-shadow: var(--shadow-sm);
  }

  :global(.btn-ghost:focus-visible) {
    outline: 2px solid var(--moss);
    outline-offset: 2px;
  }

  :global(.btn-danger) {
    background: var(--danger);
    color: #fff;
    box-shadow: var(--shadow-sm);
  }
  :global(.btn-danger:hover) { background: #c02020; }
  :global(.btn-sm) { padding: 5px 12px; font-size: 12px; }

  /* ── Cards ─────────────────────────────────────────────────────────────── */
  :global(.card) {
    background:
      radial-gradient(circle at top right, rgba(157,181,163,0.1), transparent 24%),
      linear-gradient(180deg, rgba(255,255,255,0.22), transparent 48%),
      var(--bg-raised);
    border: 1px solid var(--border);
    border-radius: 26px;
    padding: 22px 24px;
    box-shadow: var(--shadow-sm);
    position: relative;
    overflow: hidden;
    transition: box-shadow var(--transition), border-color var(--transition);
  }
  :global(.card::before) {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 1px;
    background: rgba(255,255,255,0.46);
    pointer-events: none;
  }

  :global(.card:hover) {
    box-shadow: var(--shadow-sm);
  }

  /* ── Labels & Badges ───────────────────────────────────────────────────── */
  :global(.label) {
    display: block;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-soft);
    margin-bottom: 5px;
  }

  :global(.badge) {
    display: inline-flex;
    align-items: center;
    padding: 2px 9px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    background: var(--paper);
    color: var(--text-soft);
    border: none;
  }

  /* ── Page header ───────────────────────────────────────────────────────── */
  :global(.page-header) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 24px;
    background: color-mix(in srgb, var(--bg-raised) 94%, transparent);
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
    backdrop-filter: blur(10px);
    position: sticky;
    top: 0;
    z-index: 5;
  }
  :global(.page-header h1) { font-size: 21px; font-weight: 650; }

  :global(.page-body) {
    flex: 1;
    overflow: auto;
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    padding: 20px 24px;
    min-height: 0;
    min-width: 0;
  }

  /* ── Shell layout ────────────────────────────────────────────────────────── */
  .app-shell {
    display: flex;
    height: 100dvh;
    overflow: hidden;
    animation: shellFade 360ms var(--ease);
    position: relative;
  }

  @keyframes shellFade {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @keyframes slideUp {
    from {
      opacity: 0;
      transform: translateY(12px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateX(-8px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  :global(.card) {
    animation: slideUp 380ms var(--ease) backwards;
  }

  :global(.page-body > *:nth-child(1)) { animation-delay: 0ms; }
  :global(.page-body > *:nth-child(2)) { animation-delay: 40ms; }
  :global(.page-body > *:nth-child(3)) { animation-delay: 80ms; }
  :global(.page-body > *:nth-child(4)) { animation-delay: 120ms; }
  :global(.page-body > *:nth-child(n+5)) { animation-delay: 160ms; }

  /* ── Sidebar ──────────────────────────────────────────────────────────── */
  .sidebar {
    width: 252px;
    flex-shrink: 0;
    background: linear-gradient(180deg, #243b31 0%, #21362c 100%);
    color: #ecf5ee;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    min-height: 0;
    z-index: 10;
    border-right: 1px solid rgba(255,255,255,0.08);
    box-shadow: inset -1px 0 0 rgba(255,255,255,0.02);
  }

  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 14px 12px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .sidebar-home-link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: inherit;
    text-decoration: none;
  }
  .sidebar-home-link:hover .brand-name {
    color: #f2fbf4;
  }
  .brand-icon { width: 30px; height: 30px; flex-shrink: 0; }
  .brand-name {
    font-family: var(--font-display);
    font-size: 14px;
    font-weight: 700;
    color: #e7f3ea;
    white-space: nowrap;
    overflow: hidden;
    letter-spacing: 0;
    text-transform: uppercase;
  }

  .sidebar-theme-btn {
    margin-left: auto;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 8px;
    width: 28px;
    height: 28px;
    font-size: 13px;
    color: #dbe8df;
  }

  .nav-search-wrap {
    padding: 10px 12px 0;
  }

  .nav-search-wrap input {
    width: 100%;
    background: rgba(255,255,255,0.04);
    border-color: rgba(255,255,255,0.1);
    color: #dceadf;
    font-size: 12px;
    border-radius: 7px;
  }

  .nav-search-wrap input::placeholder {
    color: rgba(231, 244, 234, 0.65);
  }

  .garden-switcher {
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
  }
  .garden-switcher select {
    width: 100%;
    background: rgba(255,255,255,0.04);
    border-color: rgba(255,255,255,0.1);
    color: #dceadf;
    font-size: 12px;
    padding: 6px 8px;
    border-radius: 7px;
    transition: background var(--transition);
  }
  .garden-switcher select:focus {
    background: rgba(255,255,255,0.12);
    box-shadow: none;
  }

  .nav-list {
    list-style: none;
    padding: 8px 6px 12px;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1px;
    overflow-y: auto;
    min-height: 0;
  }

  .nav-section-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: calc(100% - 12px);
    margin: 8px 6px 3px;
    padding: 5px 8px;
    border-radius: 6px;
    color: rgba(201, 219, 208, 0.66);
    background: transparent;
    border: 1px solid transparent;
    transition: all var(--transition);
  }

  .nav-section-btn:hover {
    background: rgba(255,255,255,0.03);
    color: rgba(216, 230, 221, 0.8);
  }

  .nav-section-title {
    font-size: 10px;
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .nav-section-meta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .nav-section-chevron {
    font-size: 10px;
    opacity: 0.7;
    transition: transform var(--transition);
  }

  .nav-section-chevron.is-collapsed {
    transform: rotate(180deg);
  }

  .nav-empty {
    margin: 16px 8px;
    padding: 10px;
    border-radius: var(--r);
    background: rgba(255,255,255,0.08);
    color: rgba(237, 247, 239, 0.8);
    font-size: 12px;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 10px;
    text-decoration: none;
    color: rgba(222, 236, 227, 0.86);
    font-size: 13px;
    font-weight: 500;
    border-radius: 7px;
    transition: all 0.15s var(--ease);
    white-space: nowrap;
    position: relative;
    border-left: 2px solid transparent;
  }
  .nav-item:hover {
    background: rgba(255,255,255,0.06);
    color: #f2faf4;
  }
  .nav-item.is-active {
    background: rgba(143, 185, 159, 0.22);
    color: #ffffff;
    font-weight: 600;
    border-left-color: #a6d0b5;
  }
  .nav-icon {
    font-size: 14px;
    flex-shrink: 0;
    width: 18px;
    text-align: center;
    opacity: 0.8;
    font-style: normal;
    line-height: 1;
    filter: none;
  }
  .nav-item.is-active .nav-icon { opacity: 1; }

  /* ── Main content ─────────────────────────────────────────────────────── */
  .main-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow-x: hidden;
    overflow-y: auto;
    min-height: 0;
    background: var(--bg);
  }

  .shell-header {
    height: 56px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 18px;
    background: color-mix(in srgb, var(--bg-raised) 82%, transparent);
    border-bottom: 1px solid var(--border);
    backdrop-filter: blur(14px);
    box-shadow: 0 1px 0 rgba(255,255,255,0.35);
  }

  .shell-header-left {
    display: flex;
    flex-direction: column;
    gap: 0;
    line-height: 1.1;
  }

  .shell-header-left strong {
    font-size: 14px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .shell-eyebrow {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-soft);
    font-weight: 700;
  }

  .theme-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: rgba(255,255,255,0.48);
    border: 1px solid var(--border);
    font-size: 14px;
    cursor: pointer;
    transition: all var(--transition);
    backdrop-filter: blur(6px);
  }
  .theme-pill:hover {
    background: rgba(255,255,255,0.72);
    border-color: var(--border-strong);
    box-shadow: var(--shadow-sm);
    transform: scale(1.08);
  }

  .shell-header-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .offline-badge {
    font-size: 12px;
    font-weight: 700;
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--warning) 40%, transparent);
    border-radius: 999px;
    padding: 3px 10px;
    white-space: nowrap;
  }

  .command-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 32px;
    padding: 0 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.48);
    color: var(--text-soft);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
    transition: all var(--transition);
    backdrop-filter: blur(6px);
  }

  .command-pill:hover {
    color: var(--text);
    border-color: var(--border-strong);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }

  .mobile-menu-btn,
  .sidebar-backdrop,
  .mobile-dock {
    display: none;
  }

  .command-overlay {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 8vh 16px 16px;
  }

  .command-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(17, 27, 21, 0.44);
    backdrop-filter: blur(8px);
    border: none;
  }

  .command-card {
    position: relative;
    width: min(760px, 100%);
    border-radius: 24px;
    border: 1px solid var(--border);
    background:
      radial-gradient(circle at top right, rgba(157,181,163,0.16), transparent 30%),
      linear-gradient(180deg, rgba(255,255,255,0.2), transparent 56%),
      var(--bg-raised);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }

  .command-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px;
    border-bottom: 1px solid var(--border);
  }

  .command-header strong {
    font-size: 13px;
    letter-spacing: 0.02em;
  }

  .command-close {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 1px solid var(--border);
    color: var(--text-soft);
    transition: all var(--transition);
  }

  .command-close:hover {
    color: var(--text);
    border-color: var(--border-strong);
    background: rgba(255,255,255,0.5);
  }

  .command-input {
    width: calc(100% - 24px);
    margin: 12px;
    height: 42px;
    border-radius: 12px;
    transition: all var(--transition), box-shadow var(--transition);
  }

  .command-input:focus {
    box-shadow: 0 0 0 3px rgba(79, 138, 105, 0.15);
    border-color: var(--moss);
  }

  .command-results {
    max-height: 46vh;
    overflow: auto;
    padding: 0 12px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .command-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.4);
    color: var(--text);
    transition: all var(--transition);
    text-align: left;
  }

  .command-item:hover,
  .command-item.is-selected {
    border-color: var(--border-strong);
    background: rgba(157,181,163,0.14);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }

  .command-label {
    font-size: 13px;
    font-weight: 600;
  }

  .command-item small {
    font-size: 11px;
    color: var(--text-soft);
  }

  .command-empty {
    padding: 16px;
    border-radius: 12px;
    border: 1px dashed var(--border);
    color: var(--text-soft);
    text-align: center;
    font-size: 12px;
  }

  .command-footer {
    padding: 10px 14px 14px;
    color: var(--text-soft);
    font-size: 11px;
    border-top: 1px solid var(--border);
  }

  .command-task-grid {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .command-task-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .command-task-grid textarea {
    width: 100%;
    resize: vertical;
  }

  .command-actions {
    padding: 0 12px 12px;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  /* ── Global utility: widget-panel ─────────────────────────────────────── */
  :global(.widget-panel) {
    background:
      radial-gradient(circle at top right, rgba(157,181,163,0.12), transparent 24%),
      linear-gradient(180deg, rgba(255,255,255,0.24), transparent 52%),
      var(--bg-raised);
    border: 1px solid var(--border);
    border-radius: 26px;
    box-shadow: var(--shadow-sm);
    position: relative;
    overflow: hidden;
    transition: transform var(--transition), box-shadow var(--transition), border-color var(--transition);
  }
  :global(.widget-panel::before) {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 1px;
    background: rgba(255,255,255,0.5);
    pointer-events: none;
  }
  :global(.widget-panel:hover) {
    transform: translateY(-1px);
    box-shadow: var(--shadow-md);
    border-color: var(--border-strong);
  }

  /* ── Toasts ───────────────────────────────────────────────────────────── */
  .toast-container {
    position: fixed;
    bottom: 24px;
    right: 24px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 100;
    pointer-events: none;
  }
  .toast {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    border-radius: var(--r3);
    font-size: 13px;
    font-weight: 600;
    background: color-mix(in srgb, var(--soil) 85%, #243b2f);
    color: #f2f8f3;
    box-shadow: var(--shadow-lg);
    animation: slideIn 0.25s var(--ease);
    backdrop-filter: blur(8px);
    transition: opacity 0.3s var(--ease), transform 0.3s var(--ease);
  }
  .toast-success { background: var(--moss); }
  .toast-error   { background: var(--danger); }
  .toast-msg { flex: 1; }
  .toast-undo {
    background: rgba(255,255,255,0.15);
    border: none;
    color: inherit;
    font-weight: 700;
    font-size: 12px;
    padding: 4px 10px;
    border-radius: 4px;
    cursor: pointer;
    white-space: nowrap;
  }
  .toast-undo:hover { background: rgba(255,255,255,0.25); }
  .toast-dismiss {
    background: none;
    border: none;
    color: inherit;
    opacity: 0.6;
    cursor: pointer;
    font-size: 14px;
    padding: 2px 6px;
    border-radius: 3px;
    white-space: nowrap;
  }
  .toast-dismiss:hover { opacity: 1; }

  /* ── Shortcut cheat sheet ─────────────────────────────────────────────── */
  .shortcut-overlay {
    position: fixed;
    inset: 0;
    z-index: 1200;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .shortcut-backdrop {
    position: absolute;
    inset: 0;
    background: var(--overlay-bg, rgba(0,0,0,0.5));
    border: none;
    cursor: pointer;
  }
  .shortcut-card {
    position: relative;
    background: var(--bg-raised);
    border: 1px solid var(--border);
    border-radius: var(--r3);
    box-shadow: var(--shadow-lg);
    padding: 18px 20px;
    width: min(520px, 92vw);
    max-height: 80vh;
    overflow-y: auto;
    animation: fadeIn 0.2s var(--ease);
  }
  .shortcut-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  .shortcut-close {
    background: none;
    border: none;
    font-size: 20px;
    cursor: pointer;
    color: var(--text-soft);
    line-height: 1;
  }
  .shortcut-grid { display: flex; flex-direction: column; gap: 6px; }
  .shortcut-row {
    display: grid;
    grid-template-columns: 90px 1fr auto;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
    border-bottom: 1px solid var(--border);
  }
  .shortcut-row:last-child { border-bottom: none; }
  .shortcut-key {
    font-family: var(--font-ui);
    font-size: 12px;
    font-weight: 700;
    background: var(--bg-inset);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 3px 8px;
    text-align: center;
    color: var(--text);
  }
  .shortcut-desc { font-size: 13px; color: var(--text); }
  .shortcut-ctx { font-size: 11px; color: var(--text-soft); text-transform: uppercase; letter-spacing: 0.04em; }

  /* ── Drag & drop global hooks ─────────────────────────────────────────── */
  :global(.dnd-dragging) { opacity: 0.5; cursor: grabbing; }
  :global(.dnd-over) {
    outline: 2px dashed var(--accent);
    outline-offset: 2px;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  @keyframes slideIn {
    from { transform: translateY(8px) scale(0.96); opacity: 0; }
    to   { transform: translateY(0)   scale(1);    opacity: 1; }
  }

  /* ── Mobile: sidebar collapses to icon strip ────────────────────────── */
  @media (max-width: 700px) {
    :global(.page-body) {
      padding: 14px 14px 84px;
    }

    .shell-header {
      padding-left: 56px;
    }

    .mobile-menu-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      position: fixed;
      top: 10px;
      left: 12px;
      width: 34px;
      height: 34px;
      z-index: 35;
      border-radius: 10px;
      background: color-mix(in srgb, var(--bg-raised) 90%, transparent);
      border: 1px solid var(--border-strong);
      box-shadow: var(--shadow-sm);
      font-size: 17px;
      color: var(--text);
    }

    .sidebar {
      position: fixed;
      top: 0;
      left: 0;
      height: 100dvh;
      width: min(82vw, 300px);
      transform: translateX(-100%);
      transition: transform 0.22s var(--ease);
      z-index: 40;
    }

    .sidebar.is-open {
      transform: translateX(0);
    }

    .sidebar-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      border: none;
      background: rgba(8, 16, 11, 0.38);
      z-index: 30;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s var(--ease);
    }

    .sidebar-backdrop.is-visible {
      opacity: 1;
      pointer-events: auto;
    }

    .mobile-dock {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      position: fixed;
      left: 10px;
      right: 10px;
      bottom: 10px;
      z-index: 25;
      border: 1px solid var(--border-strong);
      background: color-mix(in srgb, var(--bg-raised) 86%, transparent);
      backdrop-filter: blur(10px);
      border-radius: 14px;
      box-shadow: var(--shadow-md);
      padding: 4px;
      gap: 4px;
    }

    .dock-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      color: var(--text-soft);
      gap: 2px;
      font-size: 16px;
      padding: 8px 2px;
      border-radius: 10px;
    }

    .dock-item small {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    .dock-item.is-active {
      color: #fff;
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
    }

    .command-overlay {
      align-items: flex-end;
      padding: 12px;
    }

    .command-card {
      border-radius: 18px;
    }

    .command-task-row {
      grid-template-columns: 1fr;
    }

    .command-pill {
      display: none;
    }
  }
</style>
