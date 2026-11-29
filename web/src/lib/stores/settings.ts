import { writable } from 'svelte/store';
import type { AppSettings, PlantLibrarySort } from '../types.js';

function readStoredSettings(): Partial<AppSettings> | null {
  if (typeof localStorage === 'undefined') return null;

  try {
    const raw = localStorage.getItem('hpSettings');
    if (!raw) return null;
    return JSON.parse(raw) as Partial<AppSettings>;
  } catch {
    try {
      localStorage.removeItem('hpSettings');
    } catch {
      // Ignore storage cleanup failures.
    }
    return null;
  }
}

function persistSettings(value: AppSettings) {
  if (typeof localStorage === 'undefined') return;

  try {
    localStorage.setItem('hpSettings', JSON.stringify(value));
  } catch {
    // Ignore storage write failures so app startup/render still succeeds.
  }
}

function createSettingsStore() {
  const defaults: AppSettings = {
    apiKey: import.meta.env.VITE_API_KEY || '',
    theme: 'light',
    units: 'imperial',
    activeGardenId: null,
    plantLibrarySort: 'name-asc',
  };

  const stored = readStoredSettings();

  const { subscribe, set, update } = writable<AppSettings>({ ...defaults, ...stored });

  subscribe((value) => {
    persistSettings(value);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', value.theme);
    }
  });

  return {
    subscribe,
    set,
    update,
    setTheme: (theme: 'light' | 'dark') => update((s) => ({ ...s, theme })),
    setApiKey: (apiKey: string) => update((s) => ({ ...s, apiKey })),
    setGarden: (id: number | null) => update((s) => ({ ...s, activeGardenId: id })),
    setUnits: (units: 'imperial' | 'metric') => update((s) => ({ ...s, units })),
    setPlantLibrarySort: (sort: PlantLibrarySort) => update((s) => ({ ...s, plantLibrarySort: sort })),
  };
}

export const settingsStore = createSettingsStore();
