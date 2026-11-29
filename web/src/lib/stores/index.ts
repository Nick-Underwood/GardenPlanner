import { derived } from 'svelte/store';
import type { GardenCell } from '../types.js';

export { settingsStore } from './settings.js';
export { gardenStore } from './garden.js';
export { plantStore } from './plants.js';
export { brushStore } from './brush.js';
export { mapViewStore } from './mapView.js';
export { toastStore, toast, dismiss, dismissAll } from './toast.js';
export { filterStore, type TaskFilter, type TaskFilterState } from './filter.js';
export {
  spatialStore,
  selectedHomestead,
  selectedParcel,
  selectedZone,
  currentParcels,
  currentZones,
} from './spatial.js';

import { gardenStore } from './garden.js';
import { mapViewStore } from './mapView.js';

export const cellMap = derived(gardenStore, ($g) => {
  const map = new Map<string, GardenCell>();
  for (const cell of $g.cells) {
    map.set(`${cell.row}-${cell.col}`, cell);
  }
  return map;
});

export const selectedCell = derived(
  [mapViewStore, cellMap],
  ([$view, $map]) => {
    if (!$view.selectedCellId) return null;
    return $map.get($view.selectedCellId) ?? null;
  }
);

export const rotationConflicts = derived(gardenStore, ($g) => {
  const conflicts = new Set<string>();
  for (const cell of $g.cells) {
    if (!cell.cropFamily) continue;
    const recent = cell.rotationHistory.slice(-3);
    if (recent.some((h) => h.cropFamily === cell.cropFamily)) {
      conflicts.add(`${cell.row}-${cell.col}`);
    }
  }
  return conflicts;
});
