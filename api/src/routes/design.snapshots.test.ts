import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let sqliteAvailable = false;
try {
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch {
  // Native sqlite bindings unavailable in this environment.
}

const maybeDescribe = sqliteAvailable ? describe : describe.skip;

let app: import('fastify').FastifyInstance | null = null;

/** Canonical structured design state (restorable). */
function canonicalState(layerName: string, entityCount: number) {
  return {
    layers: [
      {
        name: layerName,
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
        entities: Array.from({ length: entityCount }, (_, i) => ({
          entityType: 'polygon',
          label: `bed-${i}`,
          geometry: { points: [{ x: i, y: 0 }, { x: i + 1, y: 0 }, { x: i + 1, y: 1 }] },
          style: { stroke: '#2f6f4f' },
          properties: { source: 'snapshot-test' },
        })),
      },
    ],
  };
}

maybeDescribe('design snapshots lifecycle', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  async function createGarden(): Promise<number> {
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Snapshot Garden ${Date.now()}-${Math.random()}`, gridRows: 10, gridCols: 10 },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as number;
  }

  it('creates, lists, and retrieves snapshots with layer/entity counts', async () => {
    const gardenId = await createGarden();
    // Ensure design doc exists.
    await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/design` });

    const createRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
      payload: { name: 'v1', description: 'first', designState: canonicalState('Beds', 2) },
    });
    expect(createRes.statusCode).toBe(200);
    const created = createRes.json() as { id: number; name: string; designState: { layers: unknown[] } };
    expect(created.name).toBe('v1');
    expect(Array.isArray(created.designState.layers)).toBe(true);

    const listRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
    });
    expect(listRes.statusCode).toBe(200);
    const list = listRes.json() as { snapshots: Array<{ id: number; name: string; layerCount: number; entityCount: number }> };
    const row = list.snapshots.find((s) => s.id === created.id);
    expect(row).toBeDefined();
    expect(row!.layerCount).toBe(1);
    expect(row!.entityCount).toBe(2);

    const oneRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/${created.id}`,
    });
    expect(oneRes.statusCode).toBe(200);
    const one = oneRes.json() as { id: number; designState: { layers: Array<{ entities: unknown[] }> } };
    expect(one.id).toBe(created.id);
    expect(one.designState.layers[0].entities.length).toBe(2);

    const missing = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/999999`,
    });
    expect(missing.statusCode).toBe(404);
  });

  it('restores a canonical snapshot (replacing live layers) and 422s on opaque state', async () => {
    const gardenId = await createGarden();
    await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/design` });

    // Live doc starts with a layer we expect the restore to replace.
    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: { name: 'Pre-restore layer' },
    });
    expect(layerRes.statusCode).toBe(200);

    const snapRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
      payload: { name: 'restorable', designState: canonicalState('Restored beds', 3) },
    });
    expect(snapRes.statusCode).toBe(200);
    const snapId = snapRes.json().id as number;

    const restoreRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/${snapId}/restore`,
    });
    expect(restoreRes.statusCode).toBe(200);
    const restored = restoreRes.json() as { restored: boolean; restoredLayers: number; restoredEntities: number };
    expect(restored.restored).toBe(true);
    expect(restored.restoredLayers).toBe(1);
    expect(restored.restoredEntities).toBe(3);

    // Live design now reflects ONLY the snapshot's layers.
    const designRes = await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/design` });
    expect(designRes.statusCode).toBe(200);
    const design = designRes.json() as { layers: Array<{ name: string }> };
    expect(design.layers.length).toBe(1);
    expect(design.layers[0].name).toBe('Restored beds');

    // Opaque (non-canonical) snapshot cannot be restored.
    const opaqueRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
      payload: { name: 'opaque', designState: { blob: 'free-form' } },
    });
    expect(opaqueRes.statusCode).toBe(200);
    const opaqueId = opaqueRes.json().id as number;
    const badRestore = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/${opaqueId}/restore`,
    });
    expect(badRestore.statusCode).toBe(422);

    // Restore of unknown snapshot -> 404.
    const missingRestore = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/999999/restore`,
    });
    expect(missingRestore.statusCode).toBe(404);
  });

  it('compares two snapshots structurally (layer delta + entity counts)', async () => {
    const gardenId = await createGarden();
    await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/design` });

    const aRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
      payload: { name: 'A', designState: canonicalState('Shared', 1) },
    });
    const bState = canonicalState('Shared', 4);
    (bState.layers as any[]).push({
      name: 'Only in B',
      layerIndex: 1,
      isVisible: true,
      isLocked: false,
      entities: [],
    });
    const bRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/snapshots`,
      payload: { name: 'B', designState: bState },
    });
    const aId = aRes.json().id as number;
    const bId = bRes.json().id as number;

    const cmpRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/${aId}/compare/${bId}`,
    });
    expect(cmpRes.statusCode).toBe(200);
    const cmp = cmpRes.json() as {
      snapshotA: { id: number; layerCount: number; entityCount: number };
      snapshotB: { id: number; layerCount: number; entityCount: number };
      layerDelta: { added: string[]; removed: string[]; common: string[]; entityCountDelta: Record<string, number> };
      stateDiff: unknown[];
    };
    expect(cmp.snapshotA.layerCount).toBe(1);
    expect(cmp.snapshotB.layerCount).toBe(2);
    expect(cmp.snapshotA.entityCount).toBe(1);
    expect(cmp.snapshotB.entityCount).toBe(4);
    expect(cmp.layerDelta.added).toContain('Only in B');
    expect(cmp.layerDelta.removed).toEqual([]);
    expect(cmp.layerDelta.common).toContain('Shared');
    expect(cmp.layerDelta.entityCountDelta['Shared']).toBe(3);
    expect(Array.isArray(cmp.stateDiff)).toBe(true);
    expect(cmp.stateDiff.length).toBeGreaterThan(0);

    // Compare against unknown snapshot -> 404.
    const cmp404 = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/snapshots/${aId}/compare/999999`,
    });
    expect(cmp404.statusCode).toBe(404);
  });
});
