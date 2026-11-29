import { writable } from 'svelte/store';
import type { PlantTemplate } from '../types.js';

export const plantStore = writable<{
  plants: PlantTemplate[];
  loaded: boolean;
}>({ plants: [], loaded: false });
