import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  resolveHaConfig,
  sendToHa,
  dispatchToHa,
  publishHaEntity,
  composeIrrigationEntity,
  isControllableEntity,
  parseIrrigationEntity,
  fetchIuControllerState,
  type HaSendInput,
  type HaEntityState,
} from './haClient.js';

describe('haClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.HA_BASE_URL;
    delete process.env.HA_TOKEN;
    delete process.env.HA_WEBHOOK_SECRET;
  });

  describe('resolveHaConfig', () => {
    it('returns null when no base url configured', () => {
      expect(resolveHaConfig()).toBeNull();
    });

    it('reads from env and strips trailing slash', () => {
      process.env.HA_BASE_URL = 'http://192.168.19.50:8123/';
      process.env.HA_TOKEN = 'abc';
      const cfg = resolveHaConfig();
      expect(cfg?.baseUrl).toBe('http://192.168.19.50:8123');
      expect(cfg?.token).toBe('abc');
    });

    it('honours per-request overrides', () => {
      process.env.HA_BASE_URL = 'http://env:8123';
      const cfg = resolveHaConfig({ baseUrl: 'http://override:8123', token: 'tok' });
      expect(cfg?.baseUrl).toBe('http://override:8123');
      expect(cfg?.token).toBe('tok');
    });
  });

  describe('sendToHa', () => {
    beforeEach(() => {
      process.env.HA_BASE_URL = 'http://ha.local:8123';
    });

    it('builds a service call URL and posts entity_id', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      const result = await sendToHa({ entityId: 'switch.front', service: 'switch.turn_on' });

      expect(result.ok).toBe(true);
      expect(result.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://ha.local:8123/api/services/switch/turn_on',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ entity_id: 'switch.front' }),
        }),
      );
    });

    it('adds Bearer auth header when token present', async () => {
      process.env.HA_TOKEN = 'secret-token';
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      await sendToHa({ entityId: 'switch.front', service: 'turn_on' });

      const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
      expect(headers['authorization']).toBe('Bearer secret-token');
    });

    it('signs payload with HMAC when webhook secret set', async () => {
      process.env.HA_WEBHOOK_SECRET = 'whsec';
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      await sendToHa({ entityId: 'switch.front', service: 'turn_on' });

      const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
      expect(headers['x-gp-signature']).toMatch(/^sha256=/);
    });

    it('retries then reports failure on network error', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
      vi.stubGlobal('fetch', fetchMock);

      const result = await sendToHa({ entityId: 'switch.front', service: 'turn_on' });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('ECONNREFUSED');
      expect(fetchMock.mock.calls.length).toBeGreaterThan(1); // retried
    });

    it('returns 400-style error when not configured', async () => {
      delete process.env.HA_BASE_URL;
      const result = await sendToHa({ entityId: 'switch.front', service: 'turn_on' });
      expect(result.ok).toBe(false);
      expect(result.error).toContain('not configured');
    });

    it('supports raw webhook path', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      await sendToHa({ webhookPath: '/api/webhook/gp-123', payload: { hello: 'world' } });

      expect(fetchMock).toHaveBeenCalledWith(
        'http://ha.local:8123/api/webhook/gp-123',
        expect.objectContaining({ body: JSON.stringify({ hello: 'world' }) }),
      );
    });
  });

  describe('dispatchToHa (fire-and-forget wrapper)', () => {
    beforeEach(() => {
      process.env.HA_BASE_URL = 'http://ha.local:8123';
    });

    it('returns false without throwing when unconfigured', async () => {
      delete process.env.HA_BASE_URL;
      const log = vi.fn();
      const ok = await dispatchToHa({ entityId: 'switch.x', service: 'turn_on' } as HaSendInput, log);
      expect(ok).toBe(false);
      expect(log).toHaveBeenCalled();
    });

    it('returns true on success', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }));
      const log = vi.fn();
      const ok = await dispatchToHa({ entityId: 'switch.x', service: 'turn_on' }, log);
      expect(ok).toBe(true);
    });
  });

  describe('publishHaEntity (#99 HA entity sync)', () => {
    beforeEach(() => {
      process.env.HA_BASE_URL = 'http://ha.local:8123';
    });

    it('POSTs to the REST states endpoint with state + injected source attr', async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      const entity: HaEntityState = {
        entityId: 'sensor.gardenplanner_garden_3',
        state: 'Back Yard',
        attributes: { garden_id: 3, grid_cols: 10 },
      };
      const result = await publishHaEntity(entity);

      expect(result.ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://ha.local:8123/api/states/sensor.gardenplanner_garden_3',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            state: 'Back Yard',
            attributes: { source: 'gardenplanner', garden_id: 3, grid_cols: 10 },
          }),
        }),
      );
    });

    it('adds Bearer auth header when token present', async () => {
      process.env.HA_TOKEN = 'entity-token';
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', fetchMock);

      await publishHaEntity({ entityId: 'sensor.gardenplanner_plant_1', state: 'Tomato' });

      const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
      expect(headers['authorization']).toBe('Bearer entity-token');
    });

    it('reports failure without throwing on network error', async () => {
      const fetchMock = vi.fn().mockRejectedValue(new Error('ENOTFOUND'));
      vi.stubGlobal('fetch', fetchMock);

      const result = await publishHaEntity({ entityId: 'sensor.x', state: 'y' });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('ENOTFOUND');
    });

    it('returns not-configured error when HA_BASE_URL unset', async () => {
      delete process.env.HA_BASE_URL;
      const result = await publishHaEntity({ entityId: 'sensor.x', state: 'y' });
      expect(result.ok).toBe(false);
      expect(result.error).toContain('not configured');
    });
  });

  describe('fetchIuControllerState', () => {
    it('fetches the correct controller entity with c prefix', async () => {
      process.env.HA_BASE_URL = 'http://ha:8123';
      process.env.HA_TOKEN = 'tok';
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ state: 'off', attributes: { status: 'idle', next_zone: 'none' } }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await fetchIuControllerState('c2');

      const url = fetchMock.mock.calls[0][0] as string;
      expect(url).toBe('http://ha:8123/api/states/binary_sensor.irrigation_unlimited_c2_m');
      expect(result?.status).toBe('idle');
    });

    it('returns null when HA is unreachable', async () => {
      process.env.HA_BASE_URL = 'http://ha:8123';
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
      const result = await fetchIuControllerState('c1');
      expect(result).toBeNull();
    });
  });

  describe('composeIrrigationEntity', () => {
    it('composes Rachio zone entities', () => {
      expect(composeIrrigationEntity('c1', '1')).toBe('binary_sensor.irrigation_unlimited_c1_z1');
      expect(composeIrrigationEntity('c2', '7')).toBe('binary_sensor.irrigation_unlimited_c2_z7');
      expect(composeIrrigationEntity('2', 'z3')).toBe('binary_sensor.irrigation_unlimited_c2_z3');
    });

    it('composes GC watering window entities (non-digit zone ids)', () => {
      expect(composeIrrigationEntity('c2', 's1')).toBe('binary_sensor.irrigation_unlimited_c2_s1');
      expect(composeIrrigationEntity('c1', 'S2')).toBe('binary_sensor.irrigation_unlimited_c1_s2');
    });
  });

  describe('isControllableEntity', () => {
    it('only switch.* entities are controllable', () => {
      expect(isControllableEntity('switch.e_w_front_walls')).toBe(true);
      expect(isControllableEntity('switch.front_stoop_plants')).toBe(true);
      expect(isControllableEntity('SWITCH.ZONE_8')).toBe(true);
      // IU binary_sensors are read-only reflectors — no control services on this HA
      expect(isControllableEntity('binary_sensor.irrigation_unlimited_c1_z1')).toBe(false);
      expect(isControllableEntity('binary_sensor.irrigation_unlimited_c2_s1')).toBe(false);
    });
  });

  describe('parseIrrigationEntity', () => {
    it('parses IU entities back to controller + zone', () => {
      expect(parseIrrigationEntity('binary_sensor.irrigation_unlimited_c2_z1')).toEqual({ controller: 'c2', zone: 'z1' });
      expect(parseIrrigationEntity('binary_sensor.irrigation_unlimited_c2_s1')).toEqual({ controller: 'c2', zone: 's1' });
    });

    it('returns null for non-IU entities', () => {
      expect(parseIrrigationEntity('switch.orchard_and_roses')).toBeNull();
      expect(parseIrrigationEntity('')).toBeNull();
    });
  });
});
