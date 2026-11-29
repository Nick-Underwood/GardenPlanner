import type { BrushState, GardenCell } from '$lib/types.js';

export function applyBrushPatch(brush: BrushState): Partial<GardenCell> {
  const patch: Partial<GardenCell> = {};

  switch (brush.tool) {
    case 'terrain':
      patch.terrainType = brush.terrainType;
      break;
    case 'sun':
      patch.sunExposure = brush.sunExposure;
      break;
    case 'crop':
      patch.cropFamily = brush.cropFamily;
      break;
    case 'elevation':
      patch.elevationLevel = brush.elevation;
      break;
    case 'shape':
      patch.shapeVariant = brush.shapeVariant;
      break;
    case 'irrigation':
      patch.irrigationZoneId = brush.irrigationZoneId;
      break;
    case 'erase':
      patch.terrainType = 'empty';
      patch.cropFamily = '';
      patch.elevationLevel = 0;
      patch.shapeVariant = 'default';
      patch.irrigationZoneId = null;
      break;
  }

  return patch;
}
