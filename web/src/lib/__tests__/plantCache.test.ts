import { describe, it, expect, vi, beforeEach } from 'vitest';

const hoist = vi.hoisted(() => {
  class MemStore {
    private map = new Map<string, unknown>();
    get(k: string) { return this.map.get(k); }
    put(k: string, v: unknown) { this.map.set(k, v); }
  }
  const stores = new Map<string, MemStore>();
  const fakeIDB = {
    open: (_name: string, _v: number) => {
      const req: any = {};
      queueMicrotask(() => {
        if (!stores.has(_name)) stores.set(_name, new MemStore());
        const store = stores.get(_name)!;
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx: any = {};
            tx.objectStore = () => ({
              get: (k: string) => {
                const r: any = {};
                queueMicrotask(() => { r.result = store.get(k); r.onsuccess?.(); });
                return r;
              },
              put: (v: unknown, k: string) => {
                const r: any = {};
                queueMicrotask(() => { store.put(k, v); r.onsuccess?.(); tx.oncomplete?.(); });
                return r;
              },
            });
            return tx;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { stores, fakeIDB };
});

vi.stubGlobal('indexedDB', hoist.fakeIDB);

import { loadPlants, cachePlants, getCachedPlants } from '../plantCache.js';
import type { PlantTemplate } from '../types.js';

const mk = (id: number, name: string): PlantTemplate => ({
  id, userId: null, slug: `slug-${id}`, name, emoji: '🌱', category: 'vegetable',
  cropFamily: 'cucurbit', sun: 'full', water: 'moderate', usdaZones: [6],
  plantType: 'annual', genusName: 'Cucurbita', speciesName: 'pepo', scientificName: 'Cucurbita pepo',
  spacingIn: 12, rowSpacingIn: 24, spread: { seedling: 4, midlife: 8, mature: 12 },
  daysToMaturityMin: 50, daysToMaturityMax: 60, indoorWeeksBefore: null, transplantOffset: 0,
  cultivar: '', successionIntervalDays: null, frostToleranceC: null, heatToleranceC: null,
  storageLifeDays: null, diseaseNotes: '', sourceName: 'test', sourceUrl: '',
  sourceConfidence: 'high', sourceLastVerified: '', description: '', careNotes: '',
  careInstructionsText: '', careSteps: [], careVideoUrl: '', careNotesByMonth: {},
  companionPlants: [], antagonistPlants: [], isPerennial: false, tags: [],
  createdAt: '', updatedAt: '',
} as PlantTemplate);

describe('plantCache', () => {
  beforeEach(() => { hoist.stores.clear(); });

  it('caches network results and serves them on later reads', async () => {
    const list = vi.fn(async () => [mk(1, 'Tomato'), mk(2, 'Basil')]);
    const r1 = await loadPlants(list, { maxAgeMs: 1000 });
    expect(r1.source).toBe('network');
    expect(r1.plants).toHaveLength(2);

    const cached = await getCachedPlants();
    expect(cached).toHaveLength(2);
  });

  it('falls back to cache when the network throws', async () => {
    await cachePlants([mk(1, 'Tomato')]);
    const list = vi.fn(async () => { throw new Error('network down'); });
    const r = await loadPlants(list);
    expect(r.source).toBe('cache');
    expect(r.stale).toBe(true);
    expect(r.plants).toHaveLength(1);
  });

  it('uses fresh cache without hitting the network when within maxAge', async () => {
    await cachePlants([mk(1, 'Tomato')]);
    const list = vi.fn(async () => [mk(9, 'Zucchini')]);
    const r = await loadPlants(list, { maxAgeMs: 1000 * 60 * 60 });
    expect(r.source).toBe('cache');
    expect(list).not.toHaveBeenCalled();
  });

  it('forceNetwork bypasses the fresh-cache shortcut', async () => {
    await cachePlants([mk(1, 'Tomato')]);
    const list = vi.fn(async () => [mk(9, 'Zucchini')]);
    const r = await loadPlants(list, { maxAgeMs: 1000 * 60 * 60, forceNetwork: true });
    expect(r.source).toBe('network');
    expect(list).toHaveBeenCalled();
  });

  it('returns empty when nothing cached and network fails', async () => {
    const list = vi.fn(async () => { throw new Error('down'); });
    const r = await loadPlants(list);
    expect(r.plants).toHaveLength(0);
    expect(r.stale).toBe(true);
  });
});
