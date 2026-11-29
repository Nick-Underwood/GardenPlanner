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

maybeDescribe('recommendations include design signals', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('emits out-of-bounds and missing-label design recommendations', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Recommendation Design Garden ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      headers: { 'x-user-id': '1' },
      payload: {
        name: 'Design Signal Layer',
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
      },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    const entityRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/entities`,
      headers: { 'x-user-id': '1' },
      payload: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: '',
        geometry: {
          points: [
            { x: 12, y: 12 },
            { x: 8888, y: 12 },
            { x: 8888, y: 160 },
            { x: 12, y: 160 },
          ],
        },
        style: { fill: '#778f66', stroke: '#4f6840', opacity: 0.8 },
        properties: {},
      },
    });
    expect(entityRes.statusCode).toBe(200);

    const recRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/recommendations/today?gardenId=${gardenId}`,
      headers: { 'x-user-id': '1' },
    });

    expect(recRes.statusCode).toBe(200);
    const recommendations = recRes.json() as Array<{ id: string; actionHref: string }>;

    expect(recommendations.some((item) => item.id === 'design-out-of-bounds')).toBe(true);
    expect(recommendations.some((item) => item.id === 'design-missing-labels')).toBe(true);
    expect(recommendations.filter((item) => item.id.startsWith('design-')).every((item) => item.actionHref === '/?analysis=1')).toBe(true);
  });
});
