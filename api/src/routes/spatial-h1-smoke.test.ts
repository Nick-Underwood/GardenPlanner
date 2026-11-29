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

/**
 * Smoke test for Phase H1 spatial hierarchy (ADR-0004): homesteads → parcels → zones.
 * This slice closes the "Remaining Work" blocker from PHASE_H1_COMPLETE.md — the H1
 * code was committed but never smoke-tested. We build the real app against an
 * in-memory SQLite DB and exercise the full CRUD hierarchy + ownership scoping.
 */
maybeDescribe('Phase H1 spatial hierarchy smoke test (#84)', () => {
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

  it('creates a homestead', async () => {
    const r = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Test Homestead', notes: 'smoke test' },
    });
    expect(r.statusCode).toBe(201);
    const body = r.json();
    expect(body.id).toBeGreaterThan(0);
    expect(body.name).toBe('Test Homestead');
  });

  it('creates a parcel scoped to a homestead', async () => {
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Orchard Property' },
    });
    const homesteadId = h.json().id;

    const r = await app!.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth,
      payload: { name: 'Front Orchard', homesteadId },
    });
    expect(r.statusCode).toBe(201);
    const body = r.json();
    expect(body.homesteadId).toBe(homesteadId);
    expect(body.name).toBe('Front Orchard');
  });

  it('rejects a parcel without homesteadId (400)', async () => {
    const r = await app!.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth,
      payload: { name: 'No Parent' },
    });
    expect(r.statusCode).toBe(400);
  });

  it('creates a zone scoped to a parcel', async () => {
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Veggie Prop' },
    });
    const homesteadId = h.json().id;
    const p = await app!.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth,
      payload: { name: 'Main Bed', homesteadId },
    });
    const parcelId = p.json().id;

    const r = await app!.inject({
      method: 'POST',
      url: '/api/v1/zones',
      headers: auth,
      payload: { name: 'Tomato Row', parcelId, zoneType: 'bed' },
    });
    expect(r.statusCode).toBe(201);
    const body = r.json();
    expect(body.parcelId).toBe(parcelId);
    expect(body.zoneType).toBe('bed');
  });

  it('full hierarchy: homestead → parcel → zone persists and is retrievable', async () => {
    const h = await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Full Chain' },
    });
    const homesteadId = h.json().id;
    const p = await app!.inject({
      method: 'POST',
      url: '/api/v1/parcels',
      headers: auth,
      payload: { name: 'Chain Parcel', homesteadId },
    });
    const parcelId = p.json().id;
    const z = await app!.inject({
      method: 'POST',
      url: '/api/v1/zones',
      headers: auth,
      payload: { name: 'Chain Zone', parcelId, zoneType: 'bed' },
    });
    const zoneId = z.json().id;

    // GET each back
    expect((await app!.inject({ method: 'GET', url: `/api/v1/homesteads/${homesteadId}`, headers: auth })).statusCode).toBe(200);
    expect((await app!.inject({ method: 'GET', url: `/api/v1/parcels/${parcelId}`, headers: auth })).statusCode).toBe(200);
    expect((await app!.inject({ method: 'GET', url: `/api/v1/zones/${zoneId}`, headers: auth })).statusCode).toBe(200);
  });

  it('scopes data per user (user 2 sees no user 1 homesteads)', async () => {
    await app!.inject({
      method: 'POST',
      url: '/api/v1/homesteads',
      headers: auth,
      payload: { name: 'Owner 1 Only' },
    });
    const r = await app!.inject({
      method: 'GET',
      url: '/api/v1/homesteads',
      headers: { 'x-user-id': '2' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().total).toBe(0);
  });
});
