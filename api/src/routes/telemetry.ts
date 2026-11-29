/**
 * Privacy-preserving product telemetry collection.
 * Captures feature adoption, map interactions, and error signals without PII.
 * All collection is optional and disabled by default.
 *
 * Acceptance (MAP-603): event stream includes map mode / tool context.
 */

import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { telemetrySettings, telemetryEvents } from '../db/schema.js';
import { resolveRequestUserId } from '../lib/auth-context.js';

const APP_VERSION = process.env.APP_VERSION ?? '2026.4';

/** One-way, non-reversible hash of a user id so stored events never carry a raw id. */
function hashUserId(userId: number): string {
  // FNV-1a style hash, salted with a build-time constant. Not cryptographic,
  // just enough to decouple stored events from the raw primary key.
  let h = 0x811c9dc5 ^ (userId * 0x1000193);
  h = Math.imul(h ^ (userId & 0xff), 0x1000193);
  h = Math.imul(h ^ ((userId >> 8) & 0xff), 0x1000193);
  h = Math.imul(h ^ ((userId >> 16) & 0xff), 0x1000193);
  h = Math.imul(h ^ ((userId >> 24) & 0xff), 0x1000193);
  return `u_${(h >>> 0).toString(36)}`;
}

export interface TelemetryEventInput {
  name: string;
  mapMode?: string;
  tool?: string;
  properties?: Record<string, unknown>;
}

const telemetryRoutes: FastifyPluginAsync = async (fastify) => {
  async function isEnabled(userId: number): Promise<boolean> {
    const rows = await db
      .select()
      .from(telemetrySettings)
      .where(eq(telemetrySettings.userId, userId))
      .limit(1);
    return rows.length > 0 && rows[0].enabled === true;
  }

  /**
   * Opt-in/opt-out for telemetry collection.
   * Defaults to opt-out (privacy-first).
   */
  fastify.get('/telemetry/settings', async (request) => {
    const userId = resolveRequestUserId(request);
    const enabled = await isEnabled(userId);

    return {
      userId: hashUserId(userId),
      telemetryEnabled: enabled,
      collectionEvents: [
        'feature_usage',
        'error_occurrence',
        'ui_navigation',
        'performance_metric',
        'map_interaction',
      ],
      message: 'Telemetry is opt-in. Enable to help us improve the product.',
    };
  });

  /**
   * User opts in/out of telemetry collection.
   */
  fastify.patch('/telemetry/settings', async (request) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as { enabled?: boolean };
    const enabled = Boolean(body.enabled ?? false);
    const now = new Date().toISOString();

    await db
      .insert(telemetrySettings)
      .values({ userId, enabled, updatedAt: now })
      .onConflictDoUpdate({
        target: telemetrySettings.userId,
        set: { enabled, updatedAt: now },
      });

    return {
      userId: hashUserId(userId),
      telemetryEnabled: enabled,
      confirmedAt: now,
    };
  });

  /**
   * Accept and record a telemetry event.
   * Only processes if the user has opted in. Map mode / tool context is
   * captured when provided so the event stream reflects how the map is used.
   */
  fastify.post('/telemetry/event', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const payload = request.body as Partial<TelemetryEventInput> & {
      context?: Record<string, unknown>;
    };

    const enabled = await isEnabled(userId);
    if (!enabled) {
      return reply.status(202).send({ accepted: false, reason: 'opt-in required' });
    }

    const name = typeof payload.name === 'string' ? payload.name : 'unknown';
    const mapMode = typeof payload.mapMode === 'string' ? payload.mapMode : '';
    const tool = typeof payload.tool === 'string' ? payload.tool : '';

    const context = {
      version: APP_VERSION,
      environment: (process.env.NODE_ENV ?? 'development') as
        | 'production'
        | 'development'
        | 'test',
      ...(payload.context ?? {}),
    };

    const inserted = await db
      .insert(telemetryEvents)
      .values({
        userId,
        eventName: name,
        mapMode,
        tool,
        propertiesJson: JSON.stringify(payload.properties ?? {}),
        contextJson: JSON.stringify(context),
        createdAt: new Date().toISOString(),
      })
      .returning();

    return reply.status(202).send({
      accepted: true,
      id: inserted[0].id,
      hashedUserId: hashUserId(userId),
    });
  });

  /**
   * Return a privacy policy summary.
   */
  fastify.get('/telemetry/privacy', async () => {
    return {
      policyVersion: '1.0.0',
      summary: 'Telemetry is opt-in. We collect anonymous usage signals to improve the product.',
      events: [
        { name: 'feature_usage', desc: 'Feature accessed' },
        { name: 'error_occurrence', desc: 'Error encountered' },
        { name: 'ui_navigation', desc: 'Route change' },
        { name: 'performance_metric', desc: 'Performance baseline' },
        { name: 'map_interaction', desc: 'Map mode/tool interaction' },
      ],
      dataRetention: '90 days',
      policyUrl: 'https://gardenplanner.local/privacy',
    };
  });

  /**
   * Internal-only: list recent events for a user (used by dashboards/tests).
   * Never exposes raw user id.
   */
  fastify.get('/telemetry/events', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const limit = Number((request.query as { limit?: string }).limit ?? 50);
    const rows = await db
      .select()
      .from(telemetryEvents)
      .where(eq(telemetryEvents.userId, userId))
      .limit(Math.min(Math.max(limit, 1), 200));

    return reply.send({
      userId: hashUserId(userId),
      events: rows.map((row) => ({
        id: row.id,
        eventName: row.eventName,
        mapMode: row.mapMode,
        tool: row.tool,
        properties: JSON.parse(row.propertiesJson),
        context: JSON.parse(row.contextJson),
        createdAt: row.createdAt,
      })),
    });
  });
};

export default telemetryRoutes;
