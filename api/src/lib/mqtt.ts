/**
 * Home Assistant MQTT client wrapper (#94).
 *
 * Thin wrapper over the `mqtt` npm package:
 *  - connect/reconnect with backoff (the library handles reconnection)
 *  - publish with retained flag (discovery configs are retained so HA picks
 *    them up on restart)
 *  - publish HA MQTT auto-discovery configs for irrigation zones
 *
 * Connection failures are logged, never fatal to the API process. The client
 * is created lazily from a connection string (mqtt://host:port) and torn down
 * on shutdown. All methods are safe no-ops when not connected.
 */
import mqtt, { type MqttClient } from 'mqtt';
import { db } from '../db/index.js';
import { irrigationZones, haConnectionSettings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { dispatchToHa } from './haClient.js';
import type { HaConnectionSettingsRow } from './haConnectionSettings.js';

let client: MqttClient | null = null;
let baseTopic = 'gardenplanner';
let connectionToken: string | null = null; // identifies the active connection

export interface MqttPublishResult {
  ok: boolean;
  error?: string;
}

function parseBroker(broker: string): string {
  if (!broker) throw new Error('MQTT broker URL required');
  return broker.trim();
}

/** Connect (or reconnect) to a broker described by settings. Safe to call repeatedly. */
export function connectMqtt(settings: HaConnectionSettingsRow, log: (msg: string, extra?: object) => void = () => {}): boolean {
  const broker = parseBroker(settings.mqttBroker);
  const nextToken = `${settings.userId}:${broker}`;
  if (client && connectionToken === nextToken && client.connected) {
    log('MQTT already connected', { broker });
    return true;
  }
  disconnectMqtt(log);

  try {
    client = mqtt.connect(broker, {
      username: settings.mqttUser || undefined,
      password: settings.mqttPassword || undefined,
      reconnectPeriod: 5000,
      connectTimeout: 8000,
      clientId: `gardenplanner_${settings.userId}_${Math.random().toString(16).slice(2, 8)}`,
      will: undefined,
    });
    baseTopic = settings.mqttBaseTopic || 'gardenplanner';
    connectionToken = nextToken;

    client.on('connect', () => {
      log('MQTT connected', { broker });
      subscribeToCommandTopics(log);
    });
    client.on('error', (err) => log('MQTT error', { error: err.message }));
    client.on('close', () => log('MQTT connection closed'));
    client.on('reconnect', () => log('MQTT reconnecting'));
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MQTT connect failed';
    log('MQTT connect failed', { error: message, broker });
    client = null;
    connectionToken = null;
    return false;
  }
}

/** Disconnect and drop the active client. */
export function disconnectMqtt(log: (msg: string, extra?: object) => void = () => {}): void {
  if (client) {
    try {
      client.end(true);
    } catch {
      /* ignore */
    }
    log('MQTT disconnected');
  }
  client = null;
  connectionToken = null;
  commandListenerAttached = false;
}

export function isMqttConnected(): boolean {
  return Boolean(client && client.connected);
}

/** Publish a payload (object or string) to a subtopic under the base topic. */
export function publish(base: string, topicSuffix: string, payload: unknown, opts: { retain?: boolean; qos?: 0 | 1 | 2 } = {}): MqttPublishResult {
  if (!client) return { ok: false, error: 'MQTT not connected' };
  const topic = `${base}/${topicSuffix}`.replace(/\/+/g, '/');
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  try {
    client.publish(topic, body, { retain: opts.retain ?? true, qos: opts.qos ?? 0 }, (err) => {
      if (err) console.error('[mqtt] publish error', topic, err.message);
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'publish failed' };
  }
}

/**
 * Publish HA MQTT discovery + state for an irrigation zone, so HA auto-creates
 * a switch entity. Discovery config goes to
 *   <base>/switch/<zoneId>/config
 * State goes to
 *   <base>/switch/<zoneId>/state   ("ON"|"OFF")
 */
export function publishZoneDiscovery(
  zone: { id: number; name: string; gardenId: number; haEntityId?: string | null; isActive?: boolean },
  settings: HaConnectionSettingsRow,
): MqttPublishResult {
  if (!client) return { ok: false, error: 'MQTT not connected' };
  const t = settings.mqttBaseTopic || 'gardenplanner';
  const nodeId = `zone_${zone.id}`;
  const config = {
    name: `GP: ${zone.name}`,
    unique_id: `gardenplanner_zone_${zone.id}`,
    state_topic: `${t}/switch/${nodeId}/state`,
    command_topic: `${t}/switch/${nodeId}/set`,
    payload_on: 'ON',
    payload_off: 'OFF',
    optimistic: false,
    retain: true,
    device: {
      identifiers: [`gardenplanner_zone_${zone.id}`],
      name: `GardenPlanner Zone ${zone.id}`,
      manufacturer: 'GardenPlanner',
      model: 'Irrigation Zone',
    },
  };
  const cfg = publish(t, `switch/${nodeId}/config`, config, { retain: true });
  if (!cfg.ok) return cfg;
  publish(t, `switch/${nodeId}/state`, zone.isActive === false ? 'OFF' : 'ON', { retain: true });
  return { ok: true };
}

/** Publish current zone state. */
export function publishZoneState(zoneId: number, isActive: boolean, settings: HaConnectionSettingsRow): MqttPublishResult {
  const nodeId = `zone_${zoneId}`;
  return publish(settings.mqttBaseTopic || 'gardenplanner', `switch/${nodeId}/state`, isActive ? 'ON' : 'OFF', { retain: true });
}

/** Remove discovery for a zone (empty retained config). */
export function removeZoneDiscovery(zoneId: number, settings: HaConnectionSettingsRow): MqttPublishResult {
  const nodeId = `zone_${zoneId}`;
  return publish(settings.mqttBaseTopic || 'gardenplanner', `switch/${nodeId}/config`, '', { retain: true });
}

let commandListenerAttached = false;

/**
 * Subscribe to HA MQTT command topics so the API receives ON/OFF commands
 * from Home Assistant for its irrigation zones and acknowledges them.
 *
 * HA's MQTT switch platform (optimistic: false) publishes commands to the
 * command_topic declared in each zone's discovery config:
 *   <baseTopic>/switch/<zoneId>/set
 *
 * Safe no-op when not connected — the subscription is re-established on
 * every connect event by the caller (see connectMqtt's connect handler).
 */
export function subscribeToCommandTopics(
  log: (msg: string, extra?: object) => void = () => {},
): void {
  if (!client || !client.connected) return;
  const topic = `${baseTopic}/switch/+/set`;
  try {
    client.subscribe(topic, { qos: 1 }, (err) => {
      if (err) {
        log('subscribeToCommandTopics: subscribe failed', { topic, error: err.message });
      } else {
        log('subscribeToCommandTopics: subscribed', { topic });
      }
    });
    // Attach the message handler once per client — 'connect' fires on every
    // reconnect, and re-registering would stack duplicate listeners.
    if (!commandListenerAttached) {
      commandListenerAttached = true;
      client.on('message', async (topic_, payload) => {
        const match = /\/switch\/(zone_(\d+))\/set$/.exec(topic_);
        if (!match) return;
        const zoneId = Number(match[2]);
        const cmd = payload.toString().trim().toUpperCase();
        log('MQTT command received', { zoneId, payload: cmd });
        if (cmd !== 'ON' && cmd !== 'OFF') return;

        // Acknowledge on the state topic so the HA switch entity (optimistic:
        // false) settles on the commanded state.
        publish(baseTopic, `switch/${match[1]}/state`, cmd, { retain: true });

        try {
          const [zone] = await db.select().from(irrigationZones).where(eq(irrigationZones.id, zoneId)).limit(1);
          if (!zone) {
            log('MQTT command: zone not found', { zoneId });
            return;
          }
          if (zone.haEntityId) {
            // Forward to Irrigation Unlimited (NOT switch.* — IU is the control path).
            const service = cmd === 'ON' ? 'irrigation_unlimited.turn_on' : 'irrigation_unlimited.turn_off';
            const [settings] = await db.select().from(haConnectionSettings).where(eq(haConnectionSettings.userId, zone.userId)).limit(1);
            const overrides = settings?.haBaseUrl
              ? { baseUrl: settings.haBaseUrl, token: settings.haToken || undefined }
              : undefined;
            const ok = await dispatchToHa({ service, entityId: zone.haEntityId }, log, overrides);
            log('MQTT command forwarded to IU', { zoneId, service, entityId: zone.haEntityId, ok });
          } else {
            log('MQTT command: zone has no linked HA entity — nothing to forward', { zoneId });
          }
          await db.update(irrigationZones)
            .set({
              haLastReportedState: cmd === 'ON' ? 'ON' : 'OFF',
              haLastReportedAt: new Date().toISOString(),
            })
            .where(eq(irrigationZones.id, zoneId));
        } catch (err) {
          log('MQTT command handler error', { zoneId, error: err instanceof Error ? err.message : String(err) });
        }
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'subscribe failed';
    log('subscribeToCommandTopics: subscribe error', { topic, error: message });
  }
}
