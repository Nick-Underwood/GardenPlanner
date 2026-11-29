import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';

/**
 * Route-level test for POST /api/v1/integrations/home-assistant/sync-entities (#99).
 * The route pulls the user's gardens + plants from `db` and pushes each to HA via
 * `publishHaEntity` (which uses global fetch). We mock both `db` and `fetch` so this
 * runs without a native SQLite build, verifying the entity-shaping + envelope logic.
 */

// Mock the DB layer before importing the route.
const dbSelectFromMock = vi.hoisted(() => vi.fn());
vi.mock('../db/index.js', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => dbSelectFromMock() }) }),
  },
}));

const resolveRequestUserIdMock = vi.hoisted(() => vi.fn());
vi.mock('../lib/auth-context.js', () => ({
  resolveRequestUserId: resolveRequestUserIdMock,
}));

const haRoutes = (await import('./homeassistant.js')).default;

describe('HA sync-entities route (#99)', () => {
  let app: FastifyInstance;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    process.env.HA_BASE_URL = 'http://ha.local:8123';
    process.env.HA_TOKEN = 'tok';

    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);

    resolveRequestUserIdMock.mockReturnValue(1);
    dbSelectFromMock
      // first call => gardens
      .mockResolvedValueOnce([
        { id: 3, name: 'Back Yard', gridCols: 10, gridRows: 8, user_id: 1 },
        { id: 7, name: 'Front Yard', gridCols: 6, gridRows: 4, user_id: 1 },
      ])
      // second call => plant templates (null userId = built-in)
      .mockResolvedValueOnce([
        { id: 1, slug: 'tomato', name: 'Tomato', category: 'vegetable', user_id: null },
        { id: 4, slug: 'basil', name: 'Basil', category: 'herb', user_id: 1 },
      ]);

    app = Fastify();
    await app.register(haRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    vi.restoreAllMocks();
    delete process.env.HA_BASE_URL;
    delete process.env.HA_TOKEN;
    delete process.env.HA_WEBHOOK_SECRET;
  });

  const callSync = () =>
    app.inject({ method: 'POST', url: '/api/v1/integrations/home-assistant/sync-entities' });

  it('requires authentication (401 when no user)', async () => {
    resolveRequestUserIdMock.mockReturnValue(undefined as unknown as number);
    const r = await callSync();
    expect(r.statusCode).toBe(401);
  });

  it('publishes one HA entity per garden and per plant', async () => {
    const r = await callSync();
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    // 2 gardens + 2 plants = 4 entities
    expect(body.total).toBe(4);
    expect(body.published).toBe(4);
    expect(body.failed).toBe(0);

    // One fetch POST per entity to the REST states endpoint.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain('http://ha.local:8123/api/states/sensor.gardenplanner_garden_3');
    expect(urls).toContain('http://ha.local:8123/api/states/sensor.gardenplanner_plant_1');
  });

  it('shapes garden entities with grid + friendly_name attributes', async () => {
    await callSync();
    const gardenCall = fetchMock.mock.calls.find((c) =>
      (c[0] as string).includes('gardenplanner_garden_3'),
    )!;
    const body = JSON.parse(gardenCall[1].body);
    expect(body.state).toBe('Back Yard');
    expect(body.attributes).toMatchObject({
      source: 'gardenplanner',
      garden_id: 3,
      friendly_name: 'GP Garden: Back Yard',
      grid_cols: 10,
      grid_rows: 8,
    });
  });

  it('shapes plant entities with category + slug attributes', async () => {
    await callSync();
    const plantCall = fetchMock.mock.calls.find((c) =>
      (c[0] as string).includes('gardenplanner_plant_4'),
    )!;
    const body = JSON.parse(plantCall[1].body);
    expect(body.state).toBe('Basil');
    expect(body.attributes).toMatchObject({
      source: 'gardenplanner',
      plant_id: 4,
      category: 'herb',
      slug: 'basil',
      friendly_name: 'GP Plant: Basil',
    });
  });

  it('reports partial failures without aborting the batch', async () => {
    // First publish fails, the rest succeed.
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValue({ ok: true, status: 200 });

    const r = await callSync();
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    expect(body.total).toBe(4);
    expect(body.published).toBe(3);
    expect(body.failed).toBe(1);
    expect(body.failures.length).toBeGreaterThan(0);
    // All 4 still attempted.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
