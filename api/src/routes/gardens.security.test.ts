import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let sqliteAvailable = false;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch {
  // Native module not available in this local environment.
}

const maybeDescribe = sqliteAvailable ? describe : describe.skip;

let app: import('fastify').FastifyInstance | null = null;

maybeDescribe('gardens ownership scoping', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('prevents cross-user cell bulk updates', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: 'Scoped Garden', gridRows: 2, gridCols: 2 },
    });
    expect(created.statusCode).toBe(201);
    const gardenId = created.json().id as number;

    const denied = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/gardens/${gardenId}/cells`,
      headers: { 'x-user-id': '2' },
      payload: [{ row: 0, col: 0, notes: 'malicious write attempt' }],
    });

    expect(denied.statusCode).toBe(404);
    expect(denied.json().error).toMatch(/Garden not found/i);
  });

  it('prevents cross-user lawn-zone deletion', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '11' },
      payload: { name: 'Owner Garden', gridRows: 2, gridCols: 2 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const createdZone = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/lawn-zones`,
      headers: { 'x-user-id': '11' },
      payload: { name: 'Front Strip', widthIn: 20, heightIn: 40, mowEveryDays: 7 },
    });
    expect(createdZone.statusCode).toBe(201);
    const zoneId = createdZone.json().id as number;

    const deniedDelete = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/gardens/${gardenId}/lawn-zones/${zoneId}`,
      headers: { 'x-user-id': '12' },
    });

    expect(deniedDelete.statusCode).toBe(404);
  });

  it('resizes large gardens without SQL variable overflow', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '21' },
      payload: { name: 'Large Resize Garden', gridRows: 2, gridCols: 2 },
    });
    expect(created.statusCode).toBe(201);
    const gardenId = created.json().id as number;

    const resize = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/resize`,
      headers: { 'x-user-id': '21' },
      payload: { rows: 80, cols: 80 },
    });
    expect(resize.statusCode).toBe(200);
    expect(resize.json().ok).toBe(true);

    const cells = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/cells`,
      headers: { 'x-user-id': '21' },
    });
    expect(cells.statusCode).toBe(200);
    expect((cells.json() as unknown[]).length).toBe(80 * 80);
  });
});
