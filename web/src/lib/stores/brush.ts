import { writable } from 'svelte/store';
import type { BrushState } from '../types.js';

export const brushStore = writable<BrushState>({
  tool: 'terrain',
  terrainType: 'bed',
  sunExposure: 'full',
  cropFamily: '',
  selectedPlantId: null,
  irrigationZoneId: null,
  elevation: 0,
  shapeVariant: 'default',
  bedMaterial: 'none',
  fenceType: 'picket',
  rowDirection: 'none',
});
