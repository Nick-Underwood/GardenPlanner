<script lang="ts">
	import { settingsStore } from '$lib/stores/index.js';

	// Single toggle switch: on = dark, off = light
	// Driven by settingsStore.theme, persists to localStorage via store
	function handleToggle() {
		settingsStore.setTheme($settingsStore.theme === 'light' ? 'dark' : 'light');
	}
</script>

<div class="theme-toggle" role="switch" aria-label="Dark mode" aria-checked={$settingsStore.theme === 'dark'} tabindex="0" onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleToggle(); } }} onclick={handleToggle}>
	<input type="checkbox" aria-hidden="true" tabindex="-1" checked={$settingsStore.theme === 'dark'} />
	<span class="thumb" class:is-dark={$settingsStore.theme === 'dark'}></span>
</div>

<style>
	.theme-toggle {
		display: inline-flex;
		align-items: center;
		position: relative;
		width: 44px;
		height: 24px;
		border-radius: 12px;
		background: var(--border);
		border: 1px solid var(--border);
		cursor: pointer;
		transition: background var(--transition), border-color var(--transition);
		flex-shrink: 0;
	}

	.theme-toggle:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.theme-toggle input[type="checkbox"] {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.thumb {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--text-soft);
		box-shadow: var(--shadow-sm);
		transition: transform var(--transition), background var(--transition);
	}

	.thumb.is-dark {
		transform: translateX(20px);
		background: var(--accent);
	}
</style>
