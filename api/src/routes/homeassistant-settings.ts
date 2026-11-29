import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { haConnectionSettings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { auditMutation } from '../lib/logger.js';
import { connectMqtt, disconnectMqtt, isMqttConnected, publishZoneDiscovery, subscribeToCommandTopics } from '../lib/mqtt.js';
import { resolveHaConfig } from '../lib/haClient.js';
import { badRequest } from '../lib/errors.js';
import type { HaConnectionSettingsRow } from '../lib/haConnectionSettings.js';

const settingsRoutes: FastifyPluginAsync = async (fastify) => {
  // GET current HA connection settings (no secrets returned in full — but the
  // UI needs to know if a secret is set; we return hasSecret booleans).
  fastify.get('/ha/connection', async (request) => {
    const userId = resolveRequestUserId(request);
    const [row] = await db.select().from(haConnectionSettings).where(eq(haConnectionSettings.userId, userId));
    if (!row) {
      return { configured: false, method: 'webhook', enabled: false, mqttConnected: isMqttConnected() };
    }
    const { haToken, webhookSecret, mqttPassword, ...rest } = row;
    return {
      configured: true,
      ...rest,
      hasHaToken: Boolean(haToken),
      hasWebhookSecret: Boolean(webhookSecret),
      hasMqttPassword: Boolean(mqttPassword),
      mqttConnected: isMqttConnected(),
    };
  });

  // PUT/POST save HA connection settings and (re)connect.
  // Body: { method, haBaseUrl, haToken, webhookUrl, webhookSecret, mqttBroker,
  //         mqttUser, mqttPassword, mqttBaseTopic, enabled }
  fastify.put('/ha/connection', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = (request.body ?? {}) as Record<string, unknown>;

    const method = (body.method === 'mqtt' ? 'mqtt' : 'webhook') as 'webhook' | 'mqtt';

    const values: HaConnectionSettingsRow = {
      userId,
      method,
      haBaseUrl: (body.haBaseUrl as string) ?? '',
      haToken: (body.haToken as string) ?? '',
      webhookUrl: (body.webhookUrl as string) ?? '',
      webhookSecret: (body.webhookSecret as string) ?? '',
      mqttBroker: (body.mqttBroker as string) ?? '',
      mqttUser: (body.mqttUser as string) ?? '',
      mqttPassword: (body.mqttPassword as string) ?? '',
      mqttBaseTopic: (body.mqttBaseTopic as string) ?? 'gardenplanner',
      enabled: Boolean(body.enabled ?? false),
      lastSyncAt: null,
      updatedAt: new Date().toISOString(),
    };

    await db.insert(haConnectionSettings).values(values).onConflictDoUpdate({
      target: haConnectionSettings.userId,
      set: values,
    });

    auditMutation(request, 'update', 'ha-connection', userId);

    // Connect MQTT if enabled + mqtt method.
    if (values.enabled && method === 'mqtt' && values.mqttBroker) {
      const ok = connectMqtt({ ...values, lastSyncAt: null }, (msg, extra) => request.log.info({ event: 'ha.mqtt', msg, ...extra }));
      if (!ok) {
        return reply.status(502).send({ ok: false, error: 'MQTT connection failed (see server logs).' });
      }
    } else {
      disconnectMqtt((msg) => request.log.info({ event: 'ha.mqtt', msg }));
    }

    return reply.send({ ok: true, mqttConnected: isMqttConnected() });
  });

  // POST test the configured broker/webhook.
  fastify.post('/ha/connection/test', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const [row] = await db.select().from(haConnectionSettings).where(eq(haConnectionSettings.userId, userId));
    if (!row) return badRequest(reply, 'No HA connection configured');

    if (row.method === 'mqtt' && row.mqttBroker) {
      const conn: HaConnectionSettingsRow = {
        ...row,
        method: row.method === 'mqtt' ? 'mqtt' : 'webhook',
        lastSyncAt: null,
      };
      const ok = connectMqtt(conn, (msg, extra) => request.log.info({ event: 'ha.mqtt.test', msg, ...extra }));
      return reply.send({ ok, method: 'mqtt', connected: ok });
    }

    // webhook method: probe HA base URL reachability (mirrors /integrations/home-assistant/test)
    const baseUrl = row.haBaseUrl || resolveHaConfig()?.baseUrl;
    if (!baseUrl) return badRequest(reply, 'No HA base URL configured for webhook method');
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/`, {
        headers: row.haToken ? { authorization: `Bearer ${row.haToken}` } : undefined,
      });
      return reply.send({ ok: res.ok, reachable: true, status: res.status, method: 'webhook' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'probe failed';
      return reply.status(502).send({ ok: false, reachable: false, error: message, method: 'webhook' });
    }
  });
};

export default settingsRoutes;
