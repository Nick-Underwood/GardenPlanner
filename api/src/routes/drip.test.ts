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
let gardenId = 0;
let zoneId = 0;
let templateId = 0;

maybeDescribe('Drip emitter suggestions (#91)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('creates a garden + irrigation zone to attach a drip spec', async () => {
    const g = await app!.inject({ method: 'POST', url: '/api/v1/gardens', headers: { 'x-user-id': '1' }, payload: { name: 'Drip Test Garden', gridRows: 4, gridCols: 4 } });
    expect(g.statusCode).toBe(201);
    gardenId = g.json().id;
    const z = await app!.inject({ method: 'POST', url: `/api/v1/gardens/${gardenId}/irrigation`, headers: { 'x-user-id': '1' }, payload: { name: 'Bed A', method: 'drip' } });
    expect(z.statusCode).toBe(201);
    zoneId = z.json().id;
  });

  it('saves a drip spec and auto-computes derived values', async () => {
    const res = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation/${zoneId}/drip-spec`,
      headers: { 'x-user-id': '1' },
      payload: { areaSqFt: 100, emitterSpacingIn: 12, emitterGph: 1.0, lineSpacingIn: 0, runMinutesPerDay: 30 },
    });
    expect(res.statusCode).toBe(201);
    const spec = res.json();
    expect(spec.emitterCount).toBe(10);
    expect(spec.totalGph).toBe(10);
    expect(spec.tubingFt).toBe(10);
    expect(spec.gallonsPerDay).toBe(5);
    expect(spec.lines).toBe(1);
  });

  it('retrieves the saved drip spec', async () => {
    const res = await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/irrigation/${zoneId}/drip-spec`, headers: { 'x-user-id': '1' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().emitterCount).toBe(10);
  });

  it('patches a drip spec and recomputes', async () => {
    const res = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/gardens/${gardenId}/irrigation/${zoneId}/drip-spec`,
      headers: { 'x-user-id': '1' },
      payload: { areaSqFt: 100, emitterSpacingIn: 12, emitterGph: 1.0, lineSpacingIn: 12, runMinutesPerDay: 20 },
    });
    expect(res.statusCode).toBe(200);
    const spec = res.json();
    expect(spec.lines).toBeGreaterThan(1);
    expect(spec.emitterCount).toBeGreaterThan(10);
  });

  it('returns 404 for a zone with no drip spec', async () => {
    const res = await app!.inject({ method: 'GET', url: `/api/v1/gardens/${gardenId}/irrigation/999999/drip-spec`, headers: { 'x-user-id': '1' } });
    expect(res.statusCode).toBe(404);
  });

  it('returns 3 plant drip suggestions keyed by water need', async () => {
    // Use a known plant template if one exists; otherwise create one via the
    // real /plants route (the templates table is the source of truth).
    const list = await app!.inject({ method: 'GET', url: '/api/v1/plants', headers: { 'x-user-id': '1' } });
    if (list.statusCode === 200 && (list.json().length ?? 0) > 0) {
      templateId = list.json()[0].id;
    } else {
      const created = await app!.inject({ method: 'POST', url: '/api/v1/plants', headers: { 'x-user-id': '1' }, payload: { slug: 'drip-test-tomato', name: 'Drip Test Tomato', category: 'vegetable', water: 'high', spacingIn: 24 } });
      expect(created.statusCode).toBe(201);
      templateId = created.json().id;
    }
    const res = await app!.inject({ method: 'GET', url: `/api/v1/plant-templates/${templateId}/drip-suggestions`, headers: { 'x-user-id': '1' } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.suggestions).toHaveLength(3);
    expect(body.suggestions[2].emittersPerPlant).toBe(2);
  });
});
