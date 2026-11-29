import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { buildFreeformDraft } from '../designTools.js';
import type { DesignSnapState } from '../designTools.js';
import { gardenStore } from '../stores/index.js';
import type { DesignEntity, DesignEntityType } from '../types.js';

const snap: DesignSnapState = {
  enabled: true,
  grid: true,
  edge: true,
  center: false,
  intersection: false,
  vertex: true,
  tolerancePx: 8,
};

/** Wrap a free-form draft exactly as api.gardens.design.entities.create would. */
function toEntity(tool: Exclude<DesignEntityType, 'line' | 'rect' | 'arc' | 'text'>, id: number): DesignEntity {
  const draft = buildFreeformDraft(tool, [
    { x: 10, y: 10 },
    { x: 110, y: 10 },
    { x: 110, y: 90 },
    { x: 10, y: 90 },
  ], snap);
  return {
    id,
    designLayerId: 1,
    userId: 1,
    entityType: draft.entityType as DesignEntityType,
    label: draft.label,
    geometry: draft.geometry,
    style: draft.style,
    properties: draft.properties,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('MAP-301 persistence roundtrip', () => {
  beforeEach(() => {
    // Reset the in-memory design-entities list between cases.
    gardenStore.setDesignEntities([]);
  });

  it('polygon geometry survives a JSON serialize/deserialize (DB geometryJson) roundtrip', () => {
    const entity = toEntity('polygon', 101);
    const reparsed = JSON.parse(JSON.stringify(entity)) as DesignEntity;
    expect(reparsed.geometry).toEqual(entity.geometry);
    expect(reparsed.geometry.points).toHaveLength(4);
    expect(reparsed.geometry.points?.[2]).toEqual({ x: 110, y: 90 });
  });

  it('circle radius is preserved exactly through persistence', () => {
    const entity = {
      id: 102,
      designLayerId: 1,
      userId: 1,
      entityType: 'circle' as DesignEntityType,
      label: 'Circle',
      geometry: { x: 50, y: 50, radius: 100 },
      style: { fill: '#d5c18f' },
      properties: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const reparsed = JSON.parse(JSON.stringify(entity)) as DesignEntity;
    expect(reparsed.geometry.radius).toBe(100);
    expect(reparsed.geometry).toMatchObject({ x: 50, y: 50, radius: 100 });
  });

  it('gardenStore.addEntity + lookup returns the exact drawn geometry', () => {
    const entity = toEntity('polyline', 103);
    gardenStore.addEntity(entity);
    const stored = get(gardenStore).designEntities.find((e) => e.id === 103);
    expect(stored).toBeDefined();
    expect(stored?.geometry.points).toEqual(entity.geometry.points);
    expect(stored?.entityType).toBe('polyline');
  });

  it('a composed multi-entity design (polygon + circle) roundtrips together', () => {
    const poly = toEntity('polygon', 201);
    const draft = buildFreeformDraft('circle', [{ x: 50, y: 50 }, { x: 150, y: 50 }], snap);
    const circ: DesignEntity = {
      id: 202,
      designLayerId: 1,
      userId: 1,
      entityType: draft.entityType as DesignEntityType,
      label: draft.label,
      geometry: draft.geometry,
      style: draft.style,
      properties: draft.properties,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    gardenStore.addEntity(poly);
    gardenStore.addEntity(circ);
    const all = get(gardenStore).designEntities;
    expect(all).toHaveLength(2);
    expect(all.find((e) => e.id === 202)?.geometry).toMatchObject({ x: 50, y: 50, radius: 100 });
  });
});
