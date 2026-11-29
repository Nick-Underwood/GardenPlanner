import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { db } from '../db/index.js';
import { irrigationZones, gardenCells, sensorReadings, haConnectionSettings } from '../db/schema.js';
import { eq, and, desc, sql } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { auditMutation } from '../lib/logger.js';
import {
  dispatchToHa,
  resolveHaConfig,
  composeIrrigationEntity,
  isControllableEntity,
  parseIrrigationEntity,
  fetchIuControllerState,
  fetchRainSnapshot,
  type RainSnapshot,
} from '../lib/haClient.js';
import { isMqttConnected, publishZoneDiscovery, publishZoneState, removeZoneDiscovery, subscribeToCommandTopics } from '../lib/mqtt.js';
import { isMqttMethod } from '../lib/haConnectionSettings.js';
import type { HaConnectionSettingsRow } from '../lib/haConnectionSettings.js';

const irrigationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/gardens/:gardenId/irrigation', async (request) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const zones = await db.select().from(irrigationZones)
      .where(and(eq(irrigationZones.gardenId, parseInt(gardenId)), eq(irrigationZones.userId, userId)));

    return zones.map(z => ({
      ...z,
      scheduleDays: JSON.parse(z.scheduleDaysJson ?? '[]'),
    }));
  });

  fastify.post('/gardens/:gardenId/irrigation', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const body = request.body as Record<string, unknown> & { scheduleDays?: string[] };
    if (!body.name) return reply.status(400).send({ error: 'name is required' });
    const { scheduleDays, ...rest } = body;

    const [zone] = await db.insert(irrigationZones).values({
      ...(rest as Partial<typeof irrigationZones.$inferInsert>),
      gardenId: parseInt(gardenId),
      userId,
      scheduleDaysJson: JSON.stringify(scheduleDays ?? []),
    } as any).returning();

    auditMutation(request, 'create', 'irrigation-zone', zone.id);
    reply.status(201);
    return { ...zone, scheduleDays: JSON.parse(zone.scheduleDaysJson) };
  });

  fastify.patch('/irrigation/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown> & { scheduleDays?: string[] };
    const { scheduleDays, ...rest } = body;

    const patch: Record<string, unknown> = { ...rest, updatedAt: new Date().toISOString() };
    if (scheduleDays !== undefined) patch.scheduleDaysJson = JSON.stringify(scheduleDays);

    const [updated] = await db.update(irrigationZones)
      .set(patch as Partial<typeof irrigationZones.$inferInsert>)
      .where(and(eq(irrigationZones.id, parseInt(id)), eq(irrigationZones.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Zone not found' });
    auditMutation(request, 'update', 'irrigation-zone', parseInt(id));

    // Rename cleanup: republish MQTT discovery when the zone name changed,
    // so the HA switch entity's friendly name stays in sync.
    if (body.name !== undefined && updated.haEntityId) {
      try {
        const [settings] = await db.select().from(haConnectionSettings)
          .where(eq(haConnectionSettings.userId, userId));
        if (settings && isMqttMethod(settings.method) && isMqttConnected()) {
          const conn: HaConnectionSettingsRow = { ...settings, method: 'mqtt' };
          const dres = publishZoneDiscovery(
            { id: updated.id, name: updated.name, gardenId: updated.gardenId, haEntityId: updated.haEntityId, isActive: updated.isActive },
            conn,
          );
          if (!dres.ok) request.log.warn({ event: 'ha.mqtt.discovery', err: dres.error }, 'MQTT discovery republish failed');
        }
      } catch (err) {
        request.log.warn({ event: 'ha.mqtt.discovery', err: String(err) }, 'MQTT discovery republish skipped');
      }
    }

    return { ...updated, scheduleDays: JSON.parse(updated.scheduleDaysJson) };
  });

  fastify.delete('/irrigation/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const zoneId = parseInt(id);

    const deleted = db.transaction((tx) => {
      const zone = tx.select().from(irrigationZones)
        .where(and(eq(irrigationZones.id, zoneId), eq(irrigationZones.userId, userId)))
        .get();
      if (!zone) return false;

      tx.update(gardenCells)
        .set({ irrigationZoneId: null })
        .where(eq(gardenCells.irrigationZoneId, zoneId))
        .run();
      tx.delete(irrigationZones)
        .where(and(eq(irrigationZones.id, zoneId), eq(irrigationZones.userId, userId)))
        .run();
      return zone;
    });

    if (!deleted) return reply.status(404).send({ error: 'Zone not found' });
    auditMutation(request, 'delete', 'irrigation-zone', zoneId);

    // Unlink cleanup: if the zone was linked to HA over MQTT, publish an empty
    // retained discovery config so the HA switch entity is removed (no ghost
    // switch left behind after deletion).
    if (deleted.haEntityId) {
      try {
        const [settings] = await db.select().from(haConnectionSettings)
          .where(eq(haConnectionSettings.userId, userId));
        if (settings && isMqttMethod(settings.method) && isMqttConnected()) {
          const conn: HaConnectionSettingsRow = { ...settings, method: 'mqtt' };
          const rres = removeZoneDiscovery(zoneId, conn);
          if (!rres.ok) request.log.warn({ event: 'ha.mqtt.discovery', err: rres.error }, 'MQTT discovery removal failed');
        }
      } catch (err) {
        request.log.warn({ event: 'ha.mqtt.discovery', err: String(err) }, 'MQTT discovery removal skipped');
      }
    }

    reply.status(204).send();
  });

  // ── Phase 3: HA Sync Endpoints ──────────────────────────────────────────────

  // GP → HA: Link a GP irrigation zone to an HA entity
  // POST /irrigation/:id/sync-to-ha
  // Body: { ha_entity_id, ha_controller_id?, ha_zone_id? }
  fastify.post('/irrigation/:id/sync-to-ha', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as {
      ha_entity_id: string;
      ha_controller_id?: string;
      ha_zone_id?: string;
      si_bucket_entity_id?: string | null;
    };

    if (!body.ha_entity_id) {
      return reply.status(400).send({ error: 'ha_entity_id is required' });
    }

    const [updated] = await db.update(irrigationZones)
      .set({
        haEntityId: body.ha_entity_id,
        haControllerId: body.ha_controller_id ?? null,
        haZoneId: body.ha_zone_id ?? null,
        ...(body.si_bucket_entity_id !== undefined ? { siBucketEntityId: body.si_bucket_entity_id } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(irrigationZones.id, parseInt(id)), eq(irrigationZones.userId, userId)))
      .returning();

    if (!updated) return reply.status(404).send({ error: 'Zone not found' });
    auditMutation(request, 'update', 'irrigation-zone', parseInt(id), { sync: 'to-ha' });

    // NOTE: sync-to-ha is binding-only (DB columns + optional MQTT discovery).
    // No HA service call is made here — dispatching e.g. switch.turn_off would
    // toggle the real valve. Zone control happens via watering/start|stop or
    // the HA-side MQTT command path (subscribeToCommandTopics).

    // If this user's HA connection uses MQTT, publish HA MQTT discovery so the
    // zone appears as a switch in Home Assistant. Fire-and-forget.
    try {
      const [settings] = await db.select().from(haConnectionSettings)
        .where(eq(haConnectionSettings.userId, userId));
      if (settings && isMqttMethod(settings.method) && isMqttConnected()) {
        const conn: HaConnectionSettingsRow = { ...settings, method: 'mqtt' };
        const zone = { id: parseInt(id), name: updated.name, gardenId: updated.gardenId, haEntityId: updated.haEntityId, isActive: updated.isActive };
        const dres = publishZoneDiscovery(zone, conn);
        if (!dres.ok) request.log.warn({ event: 'ha.mqtt.discovery', err: dres.error }, 'MQTT discovery publish failed');
        const sres = publishZoneState(parseInt(id), updated.isActive, conn);
        if (!sres.ok) request.log.warn({ event: 'ha.mqtt.state', err: sres.error }, 'MQTT state publish failed');
      }
    } catch (err) {
      request.log.warn({ event: 'ha.mqtt.discovery', err: String(err) }, 'MQTT discovery publish skipped');
    }

    return { ok: true, zone: { ...updated, scheduleDays: JSON.parse(updated.scheduleDaysJson) } };
  });

  // HA → GP: Push watering status back to GP
  // PATCH /irrigation/:id/status
  // Body: { last_watered_at?, next_scheduled_at?, watering_status?, last_duration_seconds? }
  fastify.patch('/irrigation/:id/status', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as {
      last_watered_at?: string;
      next_scheduled_at?: string;
      watering_status?: string; // idle|watering|error|skipped
      last_duration_seconds?: number;
    };

    // Normalize empty-string timestamps to absent: the HA rest_command payload
    // always includes next_scheduled_at/last_watered_at, rendering "" when the
    // automation branch doesn't provide them.
    if (body.last_watered_at === '') body.last_watered_at = undefined;
    if (body.next_scheduled_at === '') body.next_scheduled_at = undefined;

    const VALID_STATUSES = ['idle', 'watering', 'error', 'skipped'] as const;
    if (body.watering_status !== undefined && !(VALID_STATUSES as readonly string[]).includes(body.watering_status)) {
      return reply.status(400).send({ error: `watering_status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    if (body.last_watered_at !== undefined && (typeof body.last_watered_at !== 'string' || isNaN(Date.parse(body.last_watered_at)))) {
      return reply.status(400).send({ error: 'last_watered_at must be a valid ISO 8601 timestamp' });
    }
    if (body.next_scheduled_at !== undefined && (typeof body.next_scheduled_at !== 'string' || isNaN(Date.parse(body.next_scheduled_at)))) {
      return reply.status(400).send({ error: 'next_scheduled_at must be a valid ISO 8601 timestamp' });
    }
    if (body.last_duration_seconds !== undefined && (typeof body.last_duration_seconds !== 'number' || !Number.isFinite(body.last_duration_seconds) || body.last_duration_seconds < 0)) {
      return reply.status(400).send({ error: 'last_duration_seconds must be a non-negative number' });
    }

    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.last_watered_at !== undefined) patch.lastWateredAt = body.last_watered_at;
    if (body.next_scheduled_at !== undefined) patch.nextScheduledAt = body.next_scheduled_at;
    if (body.watering_status !== undefined) patch.wateringStatus = body.watering_status;
    if (body.last_duration_seconds !== undefined) patch.lastDurationSeconds = body.last_duration_seconds;

    const [updated] = await db.update(irrigationZones)
      .set(patch as Partial<typeof irrigationZones.$inferInsert>)
      .where(and(eq(irrigationZones.id, parseInt(id)), eq(irrigationZones.userId, userId)))
      .returning();

    if (!updated) return reply.status(404).send({ error: 'Zone not found' });
    auditMutation(request, 'update', 'irrigation-zone', parseInt(id), { sync: 'status-from-ha' });
    return { ok: true, zone: { ...updated, scheduleDays: JSON.parse(updated.scheduleDaysJson) } };
  });

  // GP → HA: Get all zones with HA sync info for a garden.
  // HA (Irrigation Unlimited) owns the watering schedule; GP is a viewer +
  // manual override. This endpoint surfaces the IU controller state so GP can
  // reconcile: iuExposed tells which zones GP may control, controller.* shows
  // what IU is doing right now (status/current_zone/next_zone/sequences).
  fastify.get('/gardens/:gardenId/irrigation/sync-status', async (request) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const zones = await db.select().from(irrigationZones)
      .where(and(eq(irrigationZones.gardenId, parseInt(gardenId)), eq(irrigationZones.userId, userId)));

    const [settings] = await db.select().from(haConnectionSettings)
      .where(eq(haConnectionSettings.userId, userId));
    const overrides = settings?.haBaseUrl
      ? { baseUrl: settings.haBaseUrl, token: settings.haToken || undefined }
      : undefined;

    // Fetch each distinct IU controller's state once (graceful: null on failure).
    const controllers = [...new Set(zones.map(z => z.haControllerId).filter(Boolean))] as string[];
    const controllerStates: Record<string, Record<string, unknown> | null> = {};
    let rain: RainSnapshot | null = null;
    await Promise.all([
      ...controllers.map(async (c) => {
        controllerStates[c] = await fetchIuControllerState(c, overrides);
      }),
      (async () => { rain = await fetchRainSnapshot(overrides); })(),
    ]);

    const summarize = (attrs: Record<string, unknown> | null) => {
      if (!attrs) return null;
      const sequences = Array.isArray(attrs.sequence_status)
        ? (attrs.sequence_status as Array<Record<string, unknown>>).map(s => ({
            name: s.name,
            enabled: s.enabled,
            status: s.status,
            suspended: s.suspended ?? null,
            start: s.start ?? null,
          }))
        : [];
      return {
        status: attrs.status ?? null,
        currentZone: attrs.current_zone ?? null,
        nextZone: attrs.next_zone ?? null,
        percentComplete: attrs.percent_complete ?? null,
        zoneCount: attrs.zone_count ?? null,
        sequences,
      };
    };

    return {
      wateringDriver: 'irrigation_unlimited', // HA owns the schedule; GP overrides manually
      controllers: Object.fromEntries(controllers.map(c => [c, summarize(controllerStates[c])])),
      rain,
      zones: zones.map(z => {
        const parsed = z.haEntityId ? parseIrrigationEntity(z.haEntityId) : null;
        const iuController = z.haControllerId ?? parsed?.controller ?? null;
        const iuZone = z.haZoneId ?? parsed?.zone ?? null;
        const ctrlState = iuController ? controllerStates[iuController] : null;
        const seqSuspended = Array.isArray(ctrlState?.sequences)
          ? (ctrlState!.sequences as Array<{ status?: string; suspended?: string | null }>).some(
              (s) => s.status === 'suspended' || s.suspended,
            )
          : false;
        const bucketUnknown = !z.siBucketEntityId;
        // Today's watering decision (read-only insight for the operator):
        //   skip_rain   — controller/sequence suspended (rain gating active)
        //   watch_bucket— SI bucket not exposed to HA (can't confirm positive) -> manual caution
        //   manual      — controllable but not on a scheduled IU sequence
        //   approved    — linked + scheduled + not suspended
        let wateringDecision: 'approved' | 'skip_rain' | 'watch_bucket' | 'manual';
        if (seqSuspended) wateringDecision = 'skip_rain';
        else if (bucketUnknown) wateringDecision = 'watch_bucket';
        else if (z.haEntityId && isControllableEntity(z.haEntityId)) wateringDecision = 'manual';
        else wateringDecision = 'approved';
        return {
          id: z.id,
          name: z.name,
          haEntityId: z.haEntityId,
          haControllerId: z.haControllerId,
          haZoneId: z.haZoneId,
          iuEntityId: iuController && iuZone ? composeIrrigationEntity(iuController, iuZone) : null,
          controllable: z.haEntityId ? isControllableEntity(z.haEntityId) : false,
          siBucketEntityId: z.siBucketEntityId,
          lastWateredAt: z.lastWateredAt,
          nextScheduledAt: z.nextScheduledAt,
          wateringStatus: z.wateringStatus,
          lastDurationSeconds: z.lastDurationSeconds,
          isLinked: z.haEntityId !== null,
          wateringDecision,
        };
      }),
    };
  });

  // GP → HA: Manual watering control. Control happens via switch.turn_on/off on
  // the zone's linked switch entity (the Rachio/hose switch IU wraps). IU's own
  // binary_sensor.irrigation_unlimited_* entities are READ-ONLY reflectors and
  // have no control services — linking a zone to one is state-only.
  const controlZone = (action: 'start' | 'stop') => async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = resolveRequestUserId(request);
    const zoneId = parseInt((request.params as { id: string }).id, 10);
    if (isNaN(zoneId)) return reply.status(400).send({ error: 'Invalid zone id' });

    const [zone] = await db.select().from(irrigationZones)
      .where(and(eq(irrigationZones.id, zoneId), eq(irrigationZones.userId, userId)));
    if (!zone) return reply.status(404).send({ error: 'Zone not found' });
    if (!zone.haEntityId) return reply.status(400).send({ error: 'Zone is not linked to an HA entity' });
    if (!isControllableEntity(zone.haEntityId)) {
      return reply.status(400).send({
        error: `Entity ${zone.haEntityId} is a read-only IU state reflector — re-link this zone to its switch entity (e.g. switch.e_w_front_walls) to enable control`,
      });
    }

    const [settings] = await db.select().from(haConnectionSettings)
      .where(eq(haConnectionSettings.userId, userId));
    const overrides = settings?.haBaseUrl
      ? { baseUrl: settings.haBaseUrl, token: settings.haToken || undefined }
      : undefined;

    const service = action === 'start' ? 'switch.turn_on' : 'switch.turn_off';
    const ok = await dispatchToHa(
      { service, entityId: zone.haEntityId },
      (msg, extra) => request.log.info({ event: 'ha.control', action, msg, ...(extra ?? {}) }),
      overrides,
    );
    if (!ok) {
      return reply.status(502).send({ error: `HA dispatch failed for ${service} on ${zone.haEntityId}` });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { updatedAt: now };
    if (action === 'start') patch.wateringStatus = 'watering';
    else {
      patch.wateringStatus = 'idle';
      patch.lastWateredAt = now;
    }
    await db.update(irrigationZones).set(patch).where(eq(irrigationZones.id, zoneId));
    auditMutation(request, 'update', 'irrigation-zone', zoneId, { action, service, entityId: zone.haEntityId });

    return { ok: true, action, service, entityId: zone.haEntityId, wateringStatus: action === 'start' ? 'watering' : 'idle' };
  };

  // POST /irrigation/:id/watering/start — turn on via irrigation_unlimited
  fastify.post('/irrigation/:id/watering/start', controlZone('start'));

  // POST /irrigation/:id/watering/stop — turn off via irrigation_unlimited
  fastify.post('/irrigation/:id/watering/stop', controlZone('stop'));

  // SI bucket visibility: live Smart Irrigation bucket level for one zone.
  // GET /irrigation/:id/si-bucket
  // Requires the zone to have si_bucket_entity_id set (via sync-to-ha) and
  // HA to be configured (HA_BASE_URL / HA_TOKEN or the user's settings row).
  fastify.get('/irrigation/:id/si-bucket', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const zoneId = parseInt((request.params as { id: string }).id, 10);
    if (isNaN(zoneId)) return reply.status(400).send({ error: 'Invalid zone id' });

    const [zone] = await db.select().from(irrigationZones)
      .where(and(eq(irrigationZones.id, zoneId), eq(irrigationZones.userId, userId)));
    if (!zone) return reply.status(404).send({ error: 'Zone not found' });

    const entityId = zone.siBucketEntityId;
    if (!entityId) {
      return {
        siBucketEntityId: null,
        level: null,
        unit: null,
        lastUpdated: null,
        recommendation: 'unknown',
      };
    }

    const config = resolveHaConfig();
    if (!config) return reply.status(503).send({ error: 'HA not configured (HA_BASE_URL required)' });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${config.baseUrl}/api/states/${entityId}`, {
        headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) {
        return reply.status(502).send({ error: `HA state fetch failed (${res.status}) for ${entityId}` });
      }
      const data = (await res.json()) as {
        state?: string;
        attributes?: { unit_of_measurement?: string };
        last_updated?: string;
      };
      const level = Number.parseFloat(String(data.state ?? ''));
      const unit = data.attributes?.unit_of_measurement ?? 'in';
      const lastUpdated = data.last_updated ?? null;
      let recommendation: string;
      if (data.state === null || data.state === undefined || data.state === '' || data.state === 'unavailable' || isNaN(level)) {
        recommendation = 'unknown';
      } else if (level < 0) {
        recommendation = 'do-not-water';
      } else if (level > 0.1) {
        recommendation = 'ok';
      } else if (level > 0) {
        recommendation = 'watch';
      } else {
        recommendation = 'water';
      }
      return { siBucketEntityId: entityId, level: isNaN(level) ? null : level, unit, lastUpdated, recommendation };
    } catch (err) {
      return reply.status(502).send({
        error: `HA state fetch failed for ${entityId}: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // ── Sensor readings (historical) ─────────────────────────────────────────
  // sensorReadings was write-only (inbound HA webhook → INSERT). These routes
  // expose history: soil moisture, rain bucket levels, etc.

  // GET /gardens/:gardenId/sensor-readings
  // Query: limit (default 100, max 500), metric (optional filter, e.g. soil_moisture)
  fastify.get('/gardens/:gardenId/sensor-readings', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const gardenIdNum = parseInt(gardenId, 10);
    if (isNaN(gardenIdNum)) return reply.status(400).send({ error: 'Invalid gardenId' });

    const query = request.query as { limit?: string; metric?: string };
    let limit = Number.parseInt(query.limit ?? '100', 10);
    if (!Number.isFinite(limit) || limit < 1) limit = 100;
    if (limit > 500) limit = 500;

    const where = and(
      eq(sensorReadings.gardenId, gardenIdNum),
      eq(sensorReadings.userId, userId),
      query.metric !== undefined ? eq(sensorReadings.metric, query.metric) : undefined,
    );

    const [total, rows] = await Promise.all([
      db.select({ count: sql`count(*)` }).from(sensorReadings).where(where).get() as unknown as { count: number },
      db.select({
        id: sensorReadings.id,
        zoneId: sensorReadings.irrigationZoneId,
        haEntityId: sensorReadings.haEntityId,
        metric: sensorReadings.metric,
        value: sensorReadings.value,
        unit: sensorReadings.unit,
        takenAt: sensorReadings.takenAt,
      })
        .from(sensorReadings)
        .where(where)
        .orderBy(desc(sensorReadings.takenAt))
        .limit(limit),
    ]);

    return { total: Number(total?.count ?? 0), limit, data: rows };
  });

  // GET /gardens/:gardenId/sensor-readings/:zoneId
  // Most recent 100 readings for one zone.
  fastify.get('/gardens/:gardenId/sensor-readings/:zoneId', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId, zoneId } = request.params as { gardenId: string; zoneId: string };
    const gardenIdNum = parseInt(gardenId, 10);
    const zoneIdNum = parseInt(zoneId, 10);
    if (isNaN(gardenIdNum) || isNaN(zoneIdNum)) return reply.status(400).send({ error: 'Invalid gardenId or zoneId' });

    const [zone] = await db.select({ id: irrigationZones.id, name: irrigationZones.name })
      .from(irrigationZones)
      .where(and(eq(irrigationZones.id, zoneIdNum), eq(irrigationZones.userId, userId)));
    if (!zone) return reply.status(404).send({ error: 'Zone not found' });

    const rows = await db.select({
      id: sensorReadings.id,
      haEntityId: sensorReadings.haEntityId,
      metric: sensorReadings.metric,
      value: sensorReadings.value,
      unit: sensorReadings.unit,
      takenAt: sensorReadings.takenAt,
    })
      .from(sensorReadings)
      .where(and(
        eq(sensorReadings.irrigationZoneId, zoneIdNum),
        eq(sensorReadings.userId, userId),
      ))
      .orderBy(desc(sensorReadings.takenAt))
      .limit(100);

    return { zoneId: zone.id, zoneName: zone.name, data: rows };
  });
};

export default irrigationRoutes;
