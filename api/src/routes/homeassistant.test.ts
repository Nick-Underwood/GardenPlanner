import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import haRoutes from './homeassistant.js';

/**
 * Route-level test for the HA dispatcher. Mounts only the HA route plugin
 * (it has no DB dependency), so this verifies wiring + request/response
 * envelopes without a live SQLite/better-sqlite3 build.
 */
describe('HA dispatcher routes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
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

  it('GET config reports not configured when env absent', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/integrations/home-assistant/config' });
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    expect(body.configured).toBe(false);
    expect(body.baseUrl).toBeNull();
    expect(body.hasToken).toBe(false);
    expect(body.signed).toBe(false);
  });

  it('POST test returns 400 when unconfigured', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/integrations/home-assistant/test', payload: {} });
    expect(r.statusCode).toBe(400);
  });

  it('POST send returns 400 when unconfigured', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/integrations/home-assistant/send',
      payload: { entityId: 'switch.x', service: 'turn_on' },
    });
    expect(r.statusCode).toBe(400);
    expect(JSON.parse(r.body).ok).toBe(false);
  });

  it('POST send reaches HA and returns ok on 200 (mocked fetch)', async () => {
    process.env.HA_BASE_URL = 'http://ha.local:8123';
    process.env.HA_TOKEN = 'tok';
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);

    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/integrations/home-assistant/send',
      payload: { entityId: 'switch.front', service: 'switch.turn_on' },
    });
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ha.local:8123/api/services/switch/turn_on',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('POST send returns 502 when HA unreachable (mocked fetch rejects)', async () => {
    process.env.HA_BASE_URL = 'http://ha.local:8123';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/integrations/home-assistant/send',
      payload: { entityId: 'switch.front', service: 'turn_on' },
    });
    expect(r.statusCode).toBe(502);
    expect(JSON.parse(r.body).ok).toBe(false);
  });
});
