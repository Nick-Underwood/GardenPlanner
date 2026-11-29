import { describe, it, expect, beforeAll, afterAll } from 'vitest';

let sqliteAvailable = false;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch {
  // native module not available on this machine
}

const maybeDescribe = sqliteAvailable ? describe : describe.skip;
let app: import('fastify').FastifyInstance | null = null;

function unique(base: string): string {
  return `${base}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

maybeDescribe('varieties routes (integration)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('creates and retrieves a variety', async () => {
    const slug = unique('roma');

    const create = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Roma', slug, sourceConfidence: 'high' },
    });

    expect(create.statusCode).toBe(201);
    expect(create.json().slug).toBe(slug);

    const get = await app!.inject({
      method: 'GET',
      url: `/api/v1/varieties/${create.json().id}`,
    });

    expect(get.statusCode).toBe(200);
    expect(get.json().name).toBe('Roma');
  });

  it('lists with pagination envelope', async () => {
    const res = await app!.inject({
      method: 'GET',
      url: '/api/v1/varieties?limit=2&offset=0',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.total).toBe('number');
    expect(body.limit).toBe(2);
    expect(body.offset).toBe(0);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it('filters by q', async () => {
    const slug = unique('sun-gold');
    await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Sun Gold', slug, synonyms: ['goldie'] },
    });

    const byName = await app!.inject({ method: 'GET', url: '/api/v1/varieties?q=sun%20go' });
    expect(byName.statusCode).toBe(200);
    expect(byName.json().data.some((v: any) => v.slug === slug)).toBe(true);

    const bySynonym = await app!.inject({ method: 'GET', url: '/api/v1/varieties?q=goldie' });
    expect(bySynonym.statusCode).toBe(200);
    expect(bySynonym.json().data.some((v: any) => v.slug === slug)).toBe(true);
  });

  it('enforces user scoping', async () => {
    const slug = unique('private-variety');
    const create = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      headers: { 'x-user-id': '2' },
      payload: { name: 'Private', slug },
    });

    expect(create.statusCode).toBe(201);

    const visibleToUser1 = await app!.inject({ method: 'GET', url: `/api/v1/varieties/${create.json().id}` });
    expect(visibleToUser1.statusCode).toBe(404);

    const visibleToUser2 = await app!.inject({
      method: 'GET',
      url: `/api/v1/varieties/${create.json().id}`,
      headers: { 'x-user-id': '2' },
    });
    expect(visibleToUser2.statusCode).toBe(200);
  });

  it('updates and deletes a variety', async () => {
    const slug = unique('delete-me');
    const create = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Delete Me', slug },
    });

    const id = create.json().id;

    const patch = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/varieties/${id}`,
      payload: { notes: 'Updated note', sourceConfidence: 'low' },
    });

    expect(patch.statusCode).toBe(200);
    expect(patch.json().notes).toBe('Updated note');
    expect(patch.json().sourceConfidence).toBe('low');

    const del = await app!.inject({ method: 'DELETE', url: `/api/v1/varieties/${id}` });
    expect(del.statusCode).toBe(204);

    const get = await app!.inject({ method: 'GET', url: `/api/v1/varieties/${id}` });
    expect(get.statusCode).toBe(404);
  });

  it('returns context envelope for a variety', async () => {
    const slug = unique('context');
    const create = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Context Variety', slug },
    });

    expect(create.statusCode).toBe(201);

    const context = await app!.inject({
      method: 'GET',
      url: `/api/v1/varieties/${create.json().id}/context`,
    });

    expect(context.statusCode).toBe(200);
    const body = context.json();
    expect(body.variety.slug).toBe(slug);
    expect(Array.isArray(body.seedListings)).toBe(true);
    expect(Array.isArray(body.plantings)).toBe(true);
    expect(Array.isArray(body.tasks)).toBe(true);
    expect(Array.isArray(body.harvestEntries)).toBe(true);
    expect(Array.isArray(body.observations)).toBe(true);
  });

  it('returns linked records in context when variety is referenced', async () => {
    const slug = unique('linked-context');
    const varietyCreate = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Linked Context Variety', slug },
    });
    expect(varietyCreate.statusCode).toBe(201);
    const varietyId = varietyCreate.json().id as number;

    const { db } = await import('../db/index.js');
    const { gardens, seedVendors, seedListings, plantings, tasks, harvestLog, observations } = await import('../db/schema.js');

    const [garden] = await db.insert(gardens).values({
      userId: 1,
      name: unique('context-garden'),
      gridRows: 5,
      gridCols: 5,
    } as any).returning();

    const [vendor] = await db.insert(seedVendors).values({
      userId: 1,
      name: unique('context-vendor'),
    } as any).returning();

    const [listing] = await db.insert(seedListings).values({
      userId: 1,
      seedVendorId: vendor.id,
      varietyName: 'Linked Context Variety',
      varietyId,
    } as any).returning();

    const [planting] = await db.insert(plantings).values({
      userId: 1,
      gardenId: garden.id,
      seasonYear: 2026,
      row: 0,
      col: 0,
      quantity: 1,
      varietyId,
    } as any).returning();

    await db.insert(tasks).values({
      userId: 1,
      gardenId: garden.id,
      category: 'other',
      title: unique('context-task'),
      sourceType: 'manual',
      sourceRef: '',
      sourceContextJson: '{}',
      dueDate: '2026-04-28',
      varietyId,
    } as any).returning();

    await db.insert(harvestLog).values({
      userId: 1,
      gardenId: garden.id,
      harvestDate: '2026-04-28',
      quantityValue: 1,
      quantityUnit: 'lb',
      quality: 3,
      varietyId,
    } as any).returning();

    await db.insert(observations).values({
      userId: 1,
      gardenId: garden.id,
      observationDate: '2026-04-28',
      body: 'Looks healthy',
      tagsJson: '[]',
      photoUrlsJson: '[]',
      varietyId,
    } as any).returning();

    const context = await app!.inject({
      method: 'GET',
      url: `/api/v1/varieties/${varietyId}/context`,
    });

    expect(context.statusCode).toBe(200);
    const body = context.json();
    expect(body.variety.id).toBe(varietyId);
    expect(body.seedListings.some((r: any) => r.id === listing.id)).toBe(true);
    expect(body.plantings.some((r: any) => r.id === planting.id)).toBe(true);
    expect(body.tasks.length).toBeGreaterThan(0);
    expect(body.harvestEntries.length).toBeGreaterThan(0);
    expect(body.observations.length).toBeGreaterThan(0);
  });
});
