import type { FastifyPluginAsync } from 'fastify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../db/index.js';
import { irrigationZones, sensorReadings, haConnectionSettings } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { auditMutation } from '../lib/logger.js';
import { badRequest, unauthorized } from '../lib/errors.js';

/** Pure inbound-event handler — testable without a live DB or HTTP layer. */
export interface HaEventResult {
  kind: 'zone_state' | 'sensor' | 'unknown';
  action: 'updated' | 'rejected' | 'ignored';
  detail?: string;
  zoneId?: number;
  readingId?: number;
}

export function parseHaEvent(body: unknown): {
  type: 'state_changed';
  entityId: string;
  state: string;
  attributes?: Record<string, unknown>;
} | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const eventType = b.type ?? b.event_type;
  if (eventType !== 'state_changed') return null;

  // Real HA webhook payload:
  //   { event_type: "state_changed", data: { entity_id, new_state: { state, attributes }, old_state } }
  const event = (b.event ?? b.data) as Record<string, unknown> | undefined;
  if (!event || typeof event !== 'object') return null;
  const entityId = String(event.entity_id ?? '');
  if (!entityId) return null;

  let state = '';
  let attributes: Record<string, unknown> | undefined;

  // HA state_changed: the new state lives under new_state (may be null when an entity is removed).
  const newState = event.new_state as Record<string, unknown> | null | undefined;
  if (newState && typeof newState === 'object') {
    state = String(newState.state ?? '');
    attributes = (newState.attributes as Record<string, unknown>) ?? undefined;
  }
  // Custom/simplified format: flat event.state / event.attributes.
  if (state === '' && event.state !== undefined) {
    state = String(event.state ?? '');
  }
  if (!attributes && event.attributes !== undefined) {
    attributes = (event.attributes as Record<string, unknown>) ?? {};
  }
  // Fall back to old_state when new_state is absent/null (entity removal).
  if (state === '' && event.old_state && typeof event.old_state === 'object') {
    state = String((event.old_state as Record<string, unknown>).state ?? '');
  }

  return {
    type: 'state_changed',
    entityId,
    state,
    attributes,
  };
}

/**
 * Apply an HA event to the database. Looks up the zone by haEntityId; if found,
 * records its reported switch state. If the entity looks like a sensor
 * (domain `sensor`/`binary_sensor` with a gp_zone_id attribute), records a
 * soil-moisture style reading.
 */
export async function processHaEvent(
  parsed: NonNullable<ReturnType<typeof parseHaEvent>>,
  userId: number,
): Promise<HaEventResult> {
  const { entityId, state, attributes = {} } = parsed;

  // 1) Try to match an irrigation zone by its HA entity id.
  const [zone] = await db
    .select()
    .from(irrigationZones)
    .where(and(eq(irrigationZones.haEntityId, entityId), eq(irrigationZones.userId, userId)));

  if (zone) {
    const reported = state.toUpperCase() === 'ON' ? 'ON' : state.toUpperCase() === 'OFF' ? 'OFF' : 'unknown';
    await db
      .update(irrigationZones)
      .set({ haLastReportedState: reported, haLastReportedAt: new Date().toISOString() })
      .where(eq(irrigationZones.id, zone.id));
    return { kind: 'zone_state', action: 'updated', zoneId: zone.id, detail: reported };
  }

  // 2) Sensor reading: entity domain is sensor/binary_sensor and carries gp_zone_id.
  const domain = entityId.split('.')[0];
  const gpZoneId = attributes['gp_zone_id'];
  if ((domain === 'sensor' || domain === 'binary_sensor') && gpZoneId != null) {
    const [target] = await db
      .select()
      .from(irrigationZones)
      .where(and(eq(irrigationZones.id, Number(gpZoneId)), eq(irrigationZones.userId, userId)));
    if (!target) return { kind: 'sensor', action: 'rejected', detail: `unknown zone ${gpZoneId}` };

    const value = Number(state);
    if (Number.isNaN(value)) return { kind: 'sensor', action: 'rejected', detail: 'non-numeric state' };
    const metric = String(attributes['gp_metric'] ?? 'soil_moisture');
    const unit = String(attributes['unit_of_measurement'] ?? '');
    const [inserted] = await db
      .insert(sensorReadings)
      .values({
        userId,
        gardenId: target.gardenId,
        irrigationZoneId: target.id,
        haEntityId: entityId,
        metric,
        value,
        unit,
        takenAt: new Date().toISOString(),
      })
      .returning({ id: sensorReadings.id });
    return { kind: 'sensor', action: 'updated', zoneId: target.id, readingId: inserted.id };
  }

  return { kind: 'unknown', action: 'ignored', detail: `no mapping for ${entityId}` };
}

const haWebhookRoutes: FastifyPluginAsync = async (fastify) => {
  // Public-facing inbound webhook URL (so the UI can show it to the user to
  // configure in Home Assistant). Honors an optional override env var.
  fastify.get('/webhooks/ha/url', async (request) => {
    const override = process.env.HA_WEBHOOK_PUBLIC_URL;
    if (override) return { url: override.replace(/\/+$/, '') + '/api/v1/webhooks/ha' };
    const origin = request.headers.origin ?? (request.headers.host ? `http://${request.headers.host}` : '');
    if (origin) return { url: origin.replace(/\/+$/, '') + '/api/v1/webhooks/ha' };
    return { url: '/api/v1/webhooks/ha' };
  });

  // Inbound webhook from Home Assistant (signed with the configured secret).
  fastify.post('/webhooks/ha', async (request, reply) => {
    // Optional HMAC signature check (x-gp-signature). Prefer the per-user secret
    // saved via the UI; fall back to the HA_WEBHOOK_SECRET env var if set.
    const userId = resolveRequestUserId(request);
    let secret = process.env.HA_WEBHOOK_SECRET ?? '';
    if (!secret) {
      const settings = await db.select().from(haConnectionSettings)
        .where(eq(haConnectionSettings.userId, userId)).limit(1);
      if (settings.length && settings[0].webhookSecret) secret = settings[0].webhookSecret;
    }
    if (!secret) {
      return reply.status(403).send({
        error: 'Webhook auth required: set HA_WEBHOOK_SECRET env var or a webhookSecret in Home Assistant settings.',
      });
    }
    const sig = request.headers['x-gp-signature'];
    if (typeof sig !== 'string' || !verifySignature(String(request.rawBody ?? ''), sig, secret)) {
      return unauthorized(reply, 'invalid signature');
    }

    const parsed = parseHaEvent(request.body);
    if (!parsed) return badRequest(reply, 'unsupported or malformed HA event');
    const result = await processHaEvent(parsed, userId);
    auditMutation(request, 'ingest', 'ha-event', userId);
    return reply.send({ ok: true, ...result });
  });
};

function verifySignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signature.startsWith('sha256=') ? signature.slice(7) : signature;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  } catch {
    return false;
  }
}

export default haWebhookRoutes;
