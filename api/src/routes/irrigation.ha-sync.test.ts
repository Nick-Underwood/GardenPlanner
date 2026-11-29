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

maybeDescribe('HA irrigation sync — data integrity', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('persists irrigation zone state across simulated HA restarts', async () => {
    // SETUP: Create garden and irrigation zone
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `HA Sync Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    expect(gardenRes.statusCode).toBe(201);
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Front Yard Zone', method: 'drip', scheduleDays: ['Mon', 'Thu'] },
    });
    expect(zoneRes.statusCode).toBe(201);
    const zoneId = zoneRes.json().id;

    // ACT 1: Link to HA entity
    const linkRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zoneId}/sync-to-ha`,
      headers: { 'x-user-id': '1' },
      payload: {
        ha_entity_id: 'switch.front_yard_zone',
        ha_controller_id: 'c1',
        ha_zone_id: '1',
      },
    });
    expect(linkRes.statusCode).toBe(200);
    expect(linkRes.json().zone.haEntityId).toBe('switch.front_yard_zone');

    // ACT 2: Push status update from HA (simulates successful watering)
    const statusUpdate1 = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        last_watered_at: '2026-07-08T06:00:00Z',
        next_scheduled_at: '2026-07-11T06:00:00Z',
        watering_status: 'idle',
        last_duration_seconds: 1800, // 30 minutes
      },
    });
    expect(statusUpdate1.statusCode).toBe(200);
    expect(statusUpdate1.json().zone.lastWateredAt).toBe('2026-07-08T06:00:00Z');
    expect(statusUpdate1.json().zone.lastDurationSeconds).toBe(1800);

    // ACT 3: Verify data persisted (simulates HA restart + re-query)
    const getZone = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation/sync-status`,
      headers: { 'x-user-id': '1' },
    });
    expect(getZone.statusCode).toBe(200);
    const zone = getZone.json().zones.find((z: any) => z.id === zoneId);
    expect(zone).toBeDefined();
    expect(zone.lastWateredAt).toBe('2026-07-08T06:00:00Z');
    expect(zone.nextScheduledAt).toBe('2026-07-11T06:00:00Z');
    expect(zone.wateringStatus).toBe('idle');
    expect(zone.lastDurationSeconds).toBe(1800);
    expect(zone.isLinked).toBe(true);

    // ACT 4: Push second status update (simulates watering in progress)
    const statusUpdate2 = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        watering_status: 'watering',
      },
    });
    expect(statusUpdate2.statusCode).toBe(200);
    expect(statusUpdate2.json().zone.wateringStatus).toBe('watering');

    // VERIFY: Status persists after another read
    const getZone2 = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
    });
    expect(getZone2.statusCode).toBe(200);
    const zone2 = getZone2.json().find((z: any) => z.id === zoneId);
    expect(zone2.wateringStatus).toBe('watering');
  });

  it('enforces user scoping for HA sync endpoints', async () => {
    // SETUP: User 1 creates a garden and zone
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `User 1 Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    expect(gardenRes.statusCode).toBe(201);
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'User 1 Zone' },
    });
    expect(zoneRes.statusCode).toBe(201);
    const zoneId = zoneRes.json().id;

    // ACT: User 2 tries to link User 1's zone to their HA
    const linkAttempt = await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zoneId}/sync-to-ha`,
      headers: { 'x-user-id': '2' },
      payload: { ha_entity_id: 'switch.malicious_link' },
    });

    // VERIFY: Access denied
    expect(linkAttempt.statusCode).toBe(404);
    expect(linkAttempt.json().error).toMatch(/Zone not found/i);

    // ACT: User 2 tries to push status update
    const statusAttempt = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '2' },
      payload: { watering_status: 'error' },
    });

    // VERIFY: Access denied
    expect(statusAttempt.statusCode).toBe(404);
    expect(statusAttempt.json().error).toMatch(/Zone not found/i);

    // VERIFY: User 1's zone remains unchanged
    const getZone = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
    });
    expect(getZone.statusCode).toBe(200);
    const zone = getZone.json().find((z: any) => z.id === zoneId);
    expect(zone.haEntityId).toBeNull();
    expect(zone.wateringStatus).toBe('idle');
  });

  it('handles unlinked zones gracefully', async () => {
    // SETUP: Create zone without HA link
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Unlinked Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Unlinked Zone' },
    });
    const zoneId = zoneRes.json().id;

    // ACT: Push status update to unlinked zone
    const statusRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        last_watered_at: '2026-07-08T10:00:00Z',
        watering_status: 'idle',
      },
    });

    // VERIFY: Update succeeds (GardenPlanner accepts HA status even for unlinked zones)
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().zone.lastWateredAt).toBe('2026-07-08T10:00:00Z');

    // VERIFY: Sync status shows isLinked: false
    const syncStatus = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation/sync-status`,
      headers: { 'x-user-id': '1' },
    });
    expect(syncStatus.statusCode).toBe(200);
    const zone = syncStatus.json().zones.find((z: any) => z.id === zoneId);
    expect(zone.isLinked).toBe(false);
    expect(zone.haEntityId).toBeNull();
    expect(zone.lastWateredAt).toBe('2026-07-08T10:00:00Z');
  });

  it('preserves schedule metadata during status updates', async () => {
    // SETUP: Create zone with schedule
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Schedule Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: {
        name: 'Scheduled Zone',
        method: 'sprinkler',
        frequencyDays: 2,
        durationMinutes: 45,
        scheduleDays: ['Tue', 'Thu', 'Sat'],
      },
    });
    const zoneId = zoneRes.json().id;

    // ACT: Push status update from HA (only touches status fields)
    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        last_watered_at: '2026-07-08T14:00:00Z',
        watering_status: 'idle',
      },
    });

    // VERIFY: Schedule metadata unchanged
    const getZone = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
    });
    const zone = getZone.json().find((z: any) => z.id === zoneId);
    expect(zone.name).toBe('Scheduled Zone');
    expect(zone.method).toBe('sprinkler');
    expect(zone.frequencyDays).toBe(2);
    expect(zone.durationMinutes).toBe(45);
    expect(zone.scheduleDays).toEqual(['Tue', 'Thu', 'Sat']);
    expect(zone.lastWateredAt).toBe('2026-07-08T14:00:00Z');
    expect(zone.wateringStatus).toBe('idle');
  });

  it('handles partial status updates correctly', async () => {
    // SETUP
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Partial Update Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Partial Zone' },
    });
    const zoneId = zoneRes.json().id;

    // ACT 1: Set initial status
    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        last_watered_at: '2026-07-08T08:00:00Z',
        next_scheduled_at: '2026-07-10T08:00:00Z',
        watering_status: 'idle',
        last_duration_seconds: 900,
      },
    });

    // ACT 2: Partial update (only watering_status changes)
    const partialUpdate = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}/status`,
      headers: { 'x-user-id': '1' },
      payload: {
        watering_status: 'watering',
      },
    });

    // VERIFY: Only watering_status changed, rest preserved
    expect(partialUpdate.statusCode).toBe(200);
    const zone = partialUpdate.json().zone;
    expect(zone.lastWateredAt).toBe('2026-07-08T08:00:00Z'); // unchanged
    expect(zone.nextScheduledAt).toBe('2026-07-10T08:00:00Z'); // unchanged
    expect(zone.lastDurationSeconds).toBe(900); // unchanged
    expect(zone.wateringStatus).toBe('watering'); // updated
  });

  it('tracks multiple zones independently', async () => {
    // SETUP: Create garden with 3 zones
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Multi-Zone Garden ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    const gardenId = gardenRes.json().id;

    const zone1Res = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Front Zone' },
    });
    const zone1Id = zone1Res.json().id;

    const zone2Res = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Back Zone' },
    });
    const zone2Id = zone2Res.json().id;

    const zone3Res = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Side Zone' },
    });
    const zone3Id = zone3Res.json().id;

    // ACT: Link zones to different HA entities
    await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zone1Id}/sync-to-ha`,
      headers: { 'x-user-id': '1' },
      payload: { ha_entity_id: 'switch.front_zone', ha_controller_id: 'c1', ha_zone_id: '1' },
    });

    await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zone2Id}/sync-to-ha`,
      headers: { 'x-user-id': '1' },
      payload: { ha_entity_id: 'switch.back_zone', ha_controller_id: 'c1', ha_zone_id: '2' },
    });

    await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zone3Id}/sync-to-ha`,
      headers: { 'x-user-id': '1' },
      payload: { ha_entity_id: 'switch.side_zone', ha_controller_id: 'c2', ha_zone_id: '1' },
    });

    // ACT: Push different statuses to each zone
    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zone1Id}/status`,
      headers: { 'x-user-id': '1' },
      payload: { watering_status: 'idle', last_watered_at: '2026-07-08T06:00:00Z' },
    });

    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zone2Id}/status`,
      headers: { 'x-user-id': '1' },
      payload: { watering_status: 'watering' },
    });

    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zone3Id}/status`,
      headers: { 'x-user-id': '1' },
      payload: { watering_status: 'error' },
    });

    // VERIFY: Each zone has independent state
    const syncStatus = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation/sync-status`,
      headers: { 'x-user-id': '1' },
    });

    const zones = syncStatus.json().zones;
    const z1 = zones.find((z: any) => z.id === zone1Id);
    const z2 = zones.find((z: any) => z.id === zone2Id);
    const z3 = zones.find((z: any) => z.id === zone3Id);

    expect(z1.haEntityId).toBe('switch.front_zone');
    expect(z1.haControllerId).toBe('c1');
    expect(z1.haZoneId).toBe('1');
    expect(z1.wateringStatus).toBe('idle');
    expect(z1.lastWateredAt).toBe('2026-07-08T06:00:00Z');

    expect(z2.haEntityId).toBe('switch.back_zone');
    expect(z2.haControllerId).toBe('c1');
    expect(z2.haZoneId).toBe('2');
    expect(z2.wateringStatus).toBe('watering');

    expect(z3.haEntityId).toBe('switch.side_zone');
    expect(z3.haControllerId).toBe('c2');
    expect(z3.haZoneId).toBe('1');
    expect(z3.wateringStatus).toBe('error');
  });

  it('allows unlinking a zone from HA', async () => {
    // SETUP: Create and link a zone
    const gardenRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      headers: { 'x-user-id': '1' },
      payload: { name: `Unlink Garden ${Date.now()}`, gridRows: 4, gridCols: 4 },
    });
    const gardenId = gardenRes.json().id;

    const zoneRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/irrigation`,
      headers: { 'x-user-id': '1' },
      payload: { name: 'Zone to Unlink' },
    });
    const zoneId = zoneRes.json().id;

    await app!.inject({
      method: 'POST',
      url: `/api/v1/irrigation/${zoneId}/sync-to-ha`,
      headers: { 'x-user-id': '1' },
      payload: { ha_entity_id: 'switch.temp_zone' },
    });

    // ACT: Unlink by clearing HA fields
    const unlinkRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/irrigation/${zoneId}`,
      headers: { 'x-user-id': '1' },
      payload: {
        haEntityId: null,
        haControllerId: null,
        haZoneId: null,
      },
    });

    // VERIFY: Zone no longer linked
    expect(unlinkRes.statusCode).toBe(200);
    expect(unlinkRes.json().haEntityId).toBeNull();

    const syncStatus = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/irrigation/sync-status`,
      headers: { 'x-user-id': '1' },
    });
    const zone = syncStatus.json().zones.find((z: any) => z.id === zoneId);
    expect(zone.isLinked).toBe(false);
  });
});
