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

maybeDescribe('H5 homestead rollout — materialize design across gardens (#84)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  const auth = { 'x-user-id': '1' };

  it('clones the source garden design into every target garden', async () => {
    // 1) Homestead + two gardens.
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Rollout HS' },
    });
    expect(h.statusCode).toBe(201);
    const homesteadId = h.json().id as number;

    const gA = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: auth,
      payload: { name: `Source Garden ${Date.now()}`, gridRows: 10, gridCols: 10 },
    });
    expect(gA.statusCode).toBe(201);
    const sourceGardenId = gA.json().id as number;

    const gB = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: auth,
      payload: { name: `Target Garden ${Date.now()}`, gridRows: 10, gridCols: 10 },
    });
    expect(gB.statusCode).toBe(201);
    const targetGardenId = gB.json().id as number;

    // Link both gardens to the homestead.
    const linkA = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/gardens`,
      headers: auth,
      payload: { gardenId: sourceGardenId },
    });
    expect(linkA.statusCode).toBe(201);
    const linkB = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/gardens`,
      headers: auth,
      payload: { gardenId: targetGardenId },
    });
    expect(linkB.statusCode).toBe(201);

    // 2) Give the source garden a real design via a template.
    const apply = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${sourceGardenId}/design/templates/kitchen-beds/apply`,
      headers: auth,
      payload: { replaceExisting: true },
    });
    expect(apply.statusCode).toBe(200);
    const applied = apply.json() as { layers: unknown[]; entities: unknown[] };
    expect(applied.layers.length).toBeGreaterThan(0);

    // 3) Roll out from source -> target.
    const rollout = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/rollout`,
      headers: auth,
      payload: { sourceGardenId },
    });
    expect(rollout.statusCode).toBe(200);
    const payload = rollout.json() as {
      status: string;
      sourceGardenId: number;
      targets: Array<{ gardenId: number; layers: number; entities: number; replaced: boolean }>;
    };
    expect(payload.status).toBe('rolled-out');
    expect(payload.sourceGardenId).toBe(sourceGardenId);
    expect(payload.targets.length).toBe(1);
    expect(payload.targets[0].gardenId).toBe(targetGardenId);
    expect(payload.targets[0].layers).toBe(applied.layers.length);
    expect(payload.targets[0].entities).toBe(applied.entities.length);
    expect(payload.targets[0].replaced).toBe(false);

    // 4) Verify the target garden now has its own design doc with cloned content.
    const targetDesign = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${targetGardenId}/design`,
      headers: auth,
    });
    expect(targetDesign.statusCode).toBe(200);
    const td = targetDesign.json() as { id: number; layers: unknown[]; entities: unknown[] };
    expect(td.layers.length).toBe(applied.layers.length);
    expect(td.entities.length).toBe(applied.entities.length);
  });

  it('skips gardens that already have a design (unless replaceExisting)', async () => {
    // Reuse the same source/target but force a second rollout without replace.
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Rollout HS Skip' },
    });
    const homesteadId = h.json().id as number;

    const gA = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: auth,
      payload: { name: `Src ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    const sourceGardenId = gA.json().id as number;
    const gB = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: auth,
      payload: { name: `Tgt ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    const targetGardenId = gB.json().id as number;

    await app!.inject({ method: 'POST', url: `/api/v1/homesteads/${homesteadId}/gardens`, headers: auth, payload: { gardenId: sourceGardenId } });
    await app!.inject({ method: 'POST', url: `/api/v1/homesteads/${homesteadId}/gardens`, headers: auth, payload: { gardenId: targetGardenId } });
    await app!.inject({ method: 'POST', url: `/api/v1/gardens/${sourceGardenId}/design/templates/kitchen-beds/apply`, headers: auth, payload: { replaceExisting: true } });

    // First rollout populates the target.
    const first = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/rollout`,
      headers: auth,
      payload: { sourceGardenId },
    });
    expect(first.statusCode).toBe(200);
    const firstPayload = first.json() as { targets: Array<{ gardenId: number; layers: number; replaced: boolean }> };
    expect(firstPayload.targets[0].replaced).toBe(false);
    expect(firstPayload.targets[0].layers).toBeGreaterThan(0);

    // Second rollout (no replace) should skip the already-populated target.
    const second = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/rollout`,
      headers: auth,
      payload: { sourceGardenId },
    });
    expect(second.statusCode).toBe(200);
    const secondPayload = second.json() as { targets: Array<{ gardenId: number; layers: number; replaced: boolean }> };
    expect(secondPayload.targets[0].layers).toBe(0);
    expect(secondPayload.targets[0].replaced).toBe(false);

    // With replaceExisting, it should overwrite.
    const third = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/rollout`,
      headers: auth,
      payload: { sourceGardenId, replaceExisting: true },
    });
    expect(third.statusCode).toBe(200);
    const thirdPayload = third.json() as { targets: Array<{ gardenId: number; layers: number; replaced: boolean }> };
    expect(thirdPayload.targets[0].replaced).toBe(true);
    expect(thirdPayload.targets[0].layers).toBeGreaterThan(0);
  });

  it('rejects a sourceGardenId that is not linked to the homestead (400)', async () => {
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Rollout HS Bad' },
    });
    const homesteadId = h.json().id as number;
    const gA = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: auth,
      payload: { name: `Unlinked ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    const unlinkedGardenId = gA.json().id as number;

    const rollout = await app!.inject({
      method: 'POST',
      url: `/api/v1/homesteads/${homesteadId}/rollout`,
      headers: auth,
      payload: { sourceGardenId: unlinkedGardenId },
    });
    expect(rollout.statusCode).toBe(400);
  });
});
