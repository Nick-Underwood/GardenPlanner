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

maybeDescribe('varietyId query filtering (integration)', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('filters tasks, harvest, observations, seed listings, and plantings by varietyId', async () => {
    const v1Slug = unique('filter-v1');
    const v2Slug = unique('filter-v2');

    const v1Res = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Filter Variety One', slug: v1Slug },
    });
    const v2Res = await app!.inject({
      method: 'POST',
      url: '/api/v1/varieties',
      payload: { name: 'Filter Variety Two', slug: v2Slug },
    });

    expect(v1Res.statusCode).toBe(201);
    expect(v2Res.statusCode).toBe(201);

    const variety1 = v1Res.json().id as number;
    const variety2 = v2Res.json().id as number;

    const { db } = await import('../db/index.js');
    const { gardens, seedVendors, seedListings, plantings, tasks, harvestLog, observations } = await import('../db/schema.js');

    const [garden] = await db.insert(gardens).values({
      userId: 1,
      name: unique('filter-garden'),
      gridRows: 4,
      gridCols: 4,
    } as any).returning();

    const [vendor] = await db.insert(seedVendors).values({
      userId: 1,
      name: unique('filter-vendor'),
    } as any).returning();

    const [listingV1] = await db.insert(seedListings).values({
      userId: 1,
      seedVendorId: vendor.id,
      varietyName: 'Filter V1',
      varietyId: variety1,
    } as any).returning();

    await db.insert(seedListings).values({
      userId: 1,
      seedVendorId: vendor.id,
      varietyName: 'Filter V2',
      varietyId: variety2,
    } as any).returning();

    const [plantingV1] = await db.insert(plantings).values({
      userId: 1,
      gardenId: garden.id,
      seasonYear: 2026,
      row: 0,
      col: 0,
      quantity: 1,
      varietyId: variety1,
    } as any).returning();

    await db.insert(plantings).values({
      userId: 1,
      gardenId: garden.id,
      seasonYear: 2026,
      row: 0,
      col: 1,
      quantity: 1,
      varietyId: variety2,
    } as any).returning();

    await db.insert(tasks).values({
      userId: 1,
      gardenId: garden.id,
      category: 'other',
      title: unique('task-v1'),
      sourceType: 'manual',
      sourceRef: '',
      sourceContextJson: '{}',
      dueDate: '2026-04-28',
      varietyId: variety1,
    } as any).returning();

    await db.insert(tasks).values({
      userId: 1,
      gardenId: garden.id,
      category: 'other',
      title: unique('task-v2'),
      sourceType: 'manual',
      sourceRef: '',
      sourceContextJson: '{}',
      dueDate: '2026-04-28',
      varietyId: variety2,
    } as any).returning();

    await db.insert(harvestLog).values({
      userId: 1,
      gardenId: garden.id,
      harvestDate: '2026-04-28',
      quantityValue: 1,
      quantityUnit: 'lb',
      quality: 3,
      varietyId: variety1,
    } as any).returning();

    await db.insert(harvestLog).values({
      userId: 1,
      gardenId: garden.id,
      harvestDate: '2026-04-28',
      quantityValue: 1,
      quantityUnit: 'lb',
      quality: 3,
      varietyId: variety2,
    } as any).returning();

    await db.insert(observations).values({
      userId: 1,
      gardenId: garden.id,
      observationDate: '2026-04-28',
      body: 'Obs v1',
      tagsJson: '[]',
      photoUrlsJson: '[]',
      varietyId: variety1,
    } as any).returning();

    await db.insert(observations).values({
      userId: 1,
      gardenId: garden.id,
      observationDate: '2026-04-28',
      body: 'Obs v2',
      tagsJson: '[]',
      photoUrlsJson: '[]',
      varietyId: variety2,
    } as any).returning();

    const tasksRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/tasks?gardenId=${garden.id}&varietyId=${variety1}`,
    });
    expect(tasksRes.statusCode).toBe(200);
    const tasksBody = tasksRes.json();
    expect(tasksBody.data.length).toBeGreaterThan(0);
    expect(tasksBody.data.every((t: any) => t.varietyId === variety1)).toBe(true);

    const harvestRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/harvest?gardenId=${garden.id}&varietyId=${variety1}`,
    });
    expect(harvestRes.statusCode).toBe(200);
    const harvestBody = harvestRes.json();
    expect(harvestBody.data.length).toBeGreaterThan(0);
    expect(harvestBody.data.every((h: any) => h.varietyId === variety1)).toBe(true);

    const observationsRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/observations?gardenId=${garden.id}&varietyId=${variety1}`,
    });
    expect(observationsRes.statusCode).toBe(200);
    const observationsBody = observationsRes.json();
    expect(observationsBody.data.length).toBeGreaterThan(0);
    expect(observationsBody.data.every((o: any) => o.varietyId === variety1)).toBe(true);

    const listingsRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/seed-listings?varietyId=${variety1}`,
    });
    expect(listingsRes.statusCode).toBe(200);
    const listingsBody = listingsRes.json();
    expect(listingsBody.data.some((l: any) => l.id === listingV1.id)).toBe(true);
    expect(listingsBody.data.every((l: any) => l.varietyId === variety1)).toBe(true);

    const plantingsRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${garden.id}/plantings?varietyId=${variety1}`,
    });
    expect(plantingsRes.statusCode).toBe(200);
    const plantingsBody = plantingsRes.json();
    expect(plantingsBody.some((p: any) => p.id === plantingV1.id)).toBe(true);
    expect(plantingsBody.every((p: any) => p.varietyId === variety1)).toBe(true);
  });
});
