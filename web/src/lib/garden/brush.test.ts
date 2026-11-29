import { describe, expect, it } from 'vitest';
import { applyBrushPatch } from './brush.js';

describe('applyBrushPatch', () => {
  it('maps terrain tool to terrain patch', () => {
    const patch = applyBrushPatch({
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

    expect(patch).toEqual({ terrainType: 'bed' });
  });

  it('resets mutable fields when erase tool is selected', () => {
    const patch = applyBrushPatch({
      tool: 'erase',
      terrainType: 'bed',
      sunExposure: 'full',
      cropFamily: 'allium',
      selectedPlantId: null,
      irrigationZoneId: 3,
      elevation: 2,
      shapeVariant: 'organic',
      bedMaterial: 'none',
      fenceType: 'picket',
      rowDirection: 'none',
    });

    expect(patch).toMatchObject({
      terrainType: 'empty',
      cropFamily: '',
      elevationLevel: 0,
      shapeVariant: 'default',
      irrigationZoneId: null,
    });
  });
});
