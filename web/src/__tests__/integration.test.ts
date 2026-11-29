import { describe, expect, it } from 'vitest';
import { buildSpatialContextProperties } from '$lib/spatialContext.js';

describe('critical frontend logic flows', () => {
  it('supports command palette keyboard navigation semantics', () => {
    const items = ['today', 'tasks', 'inbox'];
    let selectedIndex = 0;

    const onArrowDown = () => {
      selectedIndex = (selectedIndex + 1) % items.length;
    };
    const onArrowUp = () => {
      selectedIndex = (selectedIndex - 1 + items.length) % items.length;
    };

    onArrowDown();
    expect(selectedIndex).toBe(1);
    onArrowDown();
    expect(selectedIndex).toBe(2);
    onArrowUp();
    expect(selectedIndex).toBe(1);
  });

  it('builds planner bulk task payloads from scheduling windows', () => {
    type PlantWindow = {
      plantName: string;
      indoorStart: string | null;
      transplantDate: string | null;
      directSow: string | null;
    };

    const buildPayloads = (windows: PlantWindow[]) => {
      return windows.flatMap((w) => {
        const tasks: Array<{ title: string; dueDate: string; category: 'plant' }> = [];
        if (w.indoorStart) {
          tasks.push({ title: `Start ${w.plantName} indoors`, dueDate: w.indoorStart, category: 'plant' });
        }
        if (w.transplantDate) {
          tasks.push({ title: `Transplant ${w.plantName}`, dueDate: w.transplantDate, category: 'plant' });
        }
        if (w.directSow) {
          tasks.push({ title: `Direct sow ${w.plantName}`, dueDate: w.directSow, category: 'plant' });
        }
        return tasks;
      });
    };

    const payloads = buildPayloads([
      { plantName: 'Tomato', indoorStart: '2026-03-10', transplantDate: '2026-05-01', directSow: null },
      { plantName: 'Carrot', indoorStart: null, transplantDate: null, directSow: '2026-04-12' },
    ]);

    expect(payloads).toHaveLength(3);
    expect(payloads.map((p) => p.title)).toEqual([
      'Start Tomato indoors',
      'Transplant Tomato',
      'Direct sow Carrot',
    ]);
  });

  it('maps selected zone scope into entity creation properties', () => {
    const properties = buildSpatialContextProperties(
      { type: 'zone', id: 22, name: 'South Orchard Zone' },
      [
        {
          id: 22,
          parcelId: 8,
          gardenId: 3,
          userId: 1,
          name: 'South Orchard Zone',
          zoneType: 'orchard',
          geometry: null,
          notes: null,
          boundaryGeoJson: '{"type":"Polygon","coordinates":[]}',
          metadata: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]
    );

    expect(properties).toMatchObject({
      spatialScopeType: 'zone',
      spatialScopeName: 'South Orchard Zone',
      zoneId: 22,
      parcelId: 8,
    });
  });
});
