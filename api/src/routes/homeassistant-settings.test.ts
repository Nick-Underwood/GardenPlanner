import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import settingsRoutes from './homeassistant-settings.js';

// vi.hoisted vars are available to the vi.mock factories below (which hoist above imports).
const { fakeDb, mqtt } = vi.hoisted(() => ({
  fakeDb: { select: vi.fn(), insert: vi.fn() },
  mqtt: {
    connectMqtt: vi.fn(() => true),
    disconnectMqtt: vi.fn(),
    isMqttConnected: vi.fn(() => false),
    publishZoneDiscovery: vi.fn(() => ({ ok: true })),
  },
}));

vi.mock('../db/index.js', () => ({ db: fakeDb }));
vi.mock('../lib/mqtt.js', () => mqtt);
vi.mock('../lib/haClient.js', () => ({
  resolveHaConfig: () => ({ baseUrl: 'http://ha.local' }),
}));

describe('HA connection settings routes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = Fastify();
    await app.register(settingsRoutes, { prefix: '/api/v1' });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    vi.clearAllMocks();
  });

  it('GET reports not-configured when no row', async () => {
    fakeDb.select.mockReturnValue({
      from: () => ({ where: () => Promise.resolve([]) }),
    });
    const r = await app.inject({ method: 'GET', url: '/api/v1/ha/connection' });
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    expect(body.configured).toBe(false);
    expect(body.mqttConnected).toBe(false);
  });

  it('GET returns settings without secrets when a row exists', async () => {
    fakeDb.select.mockReturnValue({
      from: () => ({
        where: () =>
          Promise.resolve([
            {
              userId: 1,
              method: 'webhook',
              haBaseUrl: 'http://ha.local',
              haToken: 'secret-token',
              webhookUrl: '',
              webhookSecret: 'shh',
              mqttBroker: '',
              mqttUser: '',
              mqttPassword: 'pw',
              mqttBaseTopic: 'gardenplanner',
              enabled: true,
              lastSyncAt: null,
              updatedAt: '2026-01-01T00:00:00Z',
            },
          ]),
      }),
    });
    const r = await app.inject({ method: 'GET', url: '/api/v1/ha/connection' });
    const body = JSON.parse(r.body);
    expect(body.configured).toBe(true);
    expect(body.hasHaToken).toBe(true);
    expect(body.hasWebhookSecret).toBe(true);
    expect(body.hasMqttPassword).toBe(true);
    expect(body.haToken).toBeUndefined();
  });

  it('PUT saves settings and does not connect MQTT for webhook method', async () => {
    fakeDb.insert.mockReturnValue({
      values: () => ({ onConflictDoUpdate: () => Promise.resolve() }),
    });
    const r = await app.inject({
      method: 'PUT',
      url: '/api/v1/ha/connection',
      payload: { method: 'webhook', haBaseUrl: 'http://ha.local', haToken: 't', enabled: true },
    });
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body).ok).toBe(true);
    expect(mqtt.connectMqtt).not.toHaveBeenCalled();
    expect(mqtt.disconnectMqtt).toHaveBeenCalled();
  });

  it('PUT connects MQTT when method is mqtt + enabled + broker set', async () => {
    fakeDb.insert.mockReturnValue({
      values: () => ({ onConflictDoUpdate: () => Promise.resolve() }),
    });
    const r = await app.inject({
      method: 'PUT',
      url: '/api/v1/ha/connection',
      payload: { method: 'mqtt', mqttBroker: 'mqtt://broker.local:1883', mqttUser: 'u', enabled: true },
    });
    expect(r.statusCode).toBe(200);
    expect(mqtt.connectMqtt).toHaveBeenCalledOnce();
  });
});
