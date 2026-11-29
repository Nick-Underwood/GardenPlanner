/**
 * Home Assistant outbound webhook client.
 *
 * GardenPlanner → Home Assistant integration (local-first, no cloud).
 *
 * Configuration is resolved from environment variables, with optional
 * per-request overrides (mirrors the Homebox integration pattern in
 * equipment.ts):
 *
 *   HA_BASE_URL     e.g. http://192.168.19.50:8123   (HAOS on the LAN)
 *   HA_TOKEN        Long-lived access token from HA profile
 *   HA_WEBHOOK_SECRET  optional shared secret used to HMAC-sign outbound
 *                      webhook payloads so HA can verify they came from GP.
 *
 * Outbound calls are retried with a bounded backoff and a hard timeout so a
 * wedged HA instance never blocks a GP request (fire-and-forget from domain
 * routes). Failures are returned to the caller for audit logging, never thrown
 * into the request path unless explicitly awaited.
 */

import { createHmac } from 'node:crypto';

export interface HaConfig {
  baseUrl: string;
  token: string | null;
  webhookSecret: string | null;
}

export interface HaSendInput {
  /** Target HA entity, e.g. "switch.e_w_front_walls" */
  entityId?: string;
  /**
   * HA service call, either:
   *  - "switch.turn_on" (domain.service), or
   *  - "turn_on" with `domain`/"entityId" (we fill domain from the entity).
   */
  service?: string;
  domain?: string;
  /** Extra service call data (e.g. { duration: "00:10:00" }). */
  serviceData?: Record<string, unknown>;
  /** Raw webhook path (after baseUrl) if you want to hit a custom webhook. */
  webhookPath?: string;
  /** Arbitrary JSON payload for raw webhook POSTs. */
  payload?: Record<string, unknown>;
}

export interface HaSendResult {
  ok: boolean;
  status?: number;
  error?: string;
  url?: string;
}

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_RETRIES = 2;
const RETRY_BACKOFF_MS = 250;

/** Resolve HA config from env, allowing per-request overrides. */
export function resolveHaConfig(overrides?: { baseUrl?: string; token?: string; webhookSecret?: string }): HaConfig | null {
  const baseUrl = overrides?.baseUrl ?? process.env.HA_BASE_URL;
  if (!baseUrl) return null;
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    token: overrides?.token ?? process.env.HA_TOKEN ?? null,
    webhookSecret: overrides?.webhookSecret ?? process.env.HA_WEBHOOK_SECRET ?? null,
  };
}

function hmacSign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

function buildHeaders(config: HaConfig, body: string): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (config.token) headers['authorization'] = `Bearer ${config.token}`;
  if (config.webhookSecret) {
    headers['x-gp-signature'] = `sha256=${hmacSign(config.webhookSecret, body)}`;
  }
  return headers;
}

function resolveServiceCall(input: HaSendInput, config: HaConfig): { url: string; body: Record<string, unknown> } {
  // Raw webhook path takes precedence.
  if (input.webhookPath) {
    return {
      url: `${config.baseUrl}${input.webhookPath.startsWith('/') ? '' : '/'}${input.webhookPath}`,
      body: input.payload ?? {},
    };
  }

  // Otherwise build a HA service call (POST /api/services/<domain>/<service>).
  let domain = input.domain;
  let service = input.service;
  if (service && service.includes('.')) {
    const [d, s] = service.split('.', 2);
    domain = d;
    service = s;
  }
  if (!domain && input.entityId) {
    domain = input.entityId.split('.', 2)[0];
  }
  if (!domain || !service) {
    throw new Error('HA service call requires service (domain.service) or domain + service, or webhookPath');
  }

  const body: Record<string, unknown> = { ...(input.serviceData ?? {}) };
  if (input.entityId) body.entity_id = input.entityId;

  return {
    url: `${config.baseUrl}/api/services/${domain}/${service}`,
    body,
  };
}

async function postWithRetry(url: string, headers: Record<string, string>, body: string): Promise<{ status: number; ok: boolean }> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      clearTimeout(timer);
      return { status: res.status, ok: res.ok };
    } catch (err) {
      clearTimeout(timer);
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * (attempt + 1)));
      }
    }
  }
  throw lastErr ?? new Error('HA request failed after retries');
}

/** Send a single outbound command to HA. Throws on unrecoverable config errors. */
export async function sendToHa(input: HaSendInput, overrides?: { baseUrl?: string; token?: string; webhookSecret?: string }): Promise<HaSendResult> {
  const config = resolveHaConfig(overrides);
  if (!config) {
    return { ok: false, error: 'HA not configured. Set HA_BASE_URL (and optionally HA_TOKEN) or pass baseUrl in the request body.' };
  }

  let call: { url: string; body: Record<string, unknown> };
  try {
    call = resolveServiceCall(input, config);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid HA service call' };
  }
  const { url, body: bodyObj } = call;
  const bodyStr = JSON.stringify(bodyObj);
  const headers = buildHeaders(config, bodyStr);

  try {
    const { status, ok } = await postWithRetry(url, headers, bodyStr);
    return { ok, status, url };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'HA request failed', url };
  }
}

/**
 * Fire-and-forget dispatch used by domain routes (e.g. irrigation). Never
 * throws; returns false when HA is unconfigured or the call failed, so callers
 * can audit-log but not block the user request.
 */
export async function dispatchToHa(input: HaSendInput, log: (msg: string, extra?: object) => void, overrides?: { baseUrl?: string; token?: string; webhookSecret?: string }): Promise<boolean> {
  const config = resolveHaConfig(overrides);
  if (!config) {
    log('HA dispatch skipped: not configured');
    return false;
  }
  const result = await sendToHa(input, overrides);
  if (!result.ok) {
    log('HA dispatch failed', { error: result.error, url: result.url, status: result.status });
  } else {
    log('HA dispatch ok', { url: result.url, status: result.status });
  }
  return result.ok;
}

/**
 * Publish a single GP entity into HA's state machine via the REST API
 * (POST /api/states/<entity_id>). Entity IDs are namespaced `gardenplanner.*`
 * so they never collide with user entities. Used by the entity-sync feature
 * (#99) to surface gardens/plants/tasks as HA sensors.
 */
export interface HaEntityState {
  entityId: string; // e.g. "sensor.gardenplanner_garden_3"
  state: string | number;
  attributes?: Record<string, unknown>;
}

export async function publishHaEntity(
  entity: HaEntityState,
  overrides?: { baseUrl?: string; token?: string; webhookSecret?: string },
): Promise<HaSendResult> {
  const config = resolveHaConfig(overrides);
  if (!config) {
    return { ok: false, error: 'HA not configured. Set HA_BASE_URL (and optionally HA_TOKEN) or pass baseUrl in the request body.' };
  }
  const url = `${config.baseUrl}/api/states/${entity.entityId}`;
  const bodyObj: Record<string, unknown> = {
    state: entity.state,
    attributes: {
      source: 'gardenplanner',
      ...(entity.attributes ?? {}),
    },
  };
  const bodyStr = JSON.stringify(bodyObj);
  const headers = buildHeaders(config, bodyStr);

  try {
    const { status, ok } = await postWithRetry(url, headers, bodyStr);
    return { ok, status, url };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'HA entity publish failed', url };
  }
}

// ── Irrigation Unlimited entity helpers ────────────────────────────────────
// IU publishes one binary_sensor per controller/zone/sequence and controls
// them via irrigation_unlimited.turn_on/turn_off (binary_sensors are read-only
// as switch.* targets — never use switch.* for IU entities).

/**
 * Compose the IU entity id for a controller + zone/sequence id.
 * Controller: 'c1' | '1' | 'c2' ...  Zone: numeric Rachio zone ('1'..'9')
 * or GC watering window ('s1'/'s2'). Examples:
 *   ('c1', '1')  → binary_sensor.irrigation_unlimited_c1_z1
 *   ('c2', 's1') → binary_sensor.irrigation_unlimited_c2_s1
 */
export function composeIrrigationEntity(controllerId: string, zoneId: string): string {
  const ctrl = controllerId.replace(/^c/i, '');
  const z = zoneId.trim().toLowerCase();
  const suffix = /^s\d+$/.test(z) ? z : `z${z.replace(/^z/, '')}`;
  return `binary_sensor.irrigation_unlimited_c${ctrl}_${suffix}`;
}

/**
 * True when a linked HA entity is controllable from GP. Only switch.* entities
 * are controllable (the Rachio/hose switches IU wraps). IU's own
 * binary_sensor.irrigation_unlimited_* entities are READ-ONLY state reflectors
 * — irrigation_unlimited.* services do not exist on this HA install.
 */
export function isControllableEntity(entityId: string): boolean {
  return entityId.trim().toLowerCase().startsWith('switch.');
}

/**
 * Inverse of composeIrrigationEntity: IU entity id → { controller, zone } | null.
 * Only meaningful for binary_sensor.irrigation_unlimited_* reflectors.
 */
export function parseIrrigationEntity(entityId: string): { controller: string; zone: string } | null {
  const m = /^binary_sensor\.irrigation_unlimited_c(\d+)_([a-z0-9]+)$/.exec(entityId.trim().toLowerCase());
  if (!m) return null;
  return { controller: `c${m[1]}`, zone: m[2] };
}

/**
 * Read an IU controller binary_sensor's attributes (status, current_zone,
 * next_zone, sequence_status …) so GP can reconcile its schedule against the
 * HA side (HA is the source of truth). Returns null when HA is unconfigured
 * or the fetch fails — callers degrade gracefully.
 */
export async function fetchIuControllerState(
  controllerId: string,
  overrides?: { baseUrl?: string; token?: string },
): Promise<Record<string, unknown> | null> {
  const config = resolveHaConfig(overrides);
  if (!config) return null;
  const entityId = `binary_sensor.irrigation_unlimited_c${controllerId.replace(/^c/i, '')}_m`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${config.baseUrl}/api/states/${entityId}`, {
      headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { state?: string; attributes?: Record<string, unknown> };
    return data.attributes ?? null;
  } catch {
    return null;
  }
}

export interface RainSnapshot {
  dailyRainIn: number | null;
  rain24hIn: number | null;
  rainfallIntensity: string | null;
  ws90CreditedRainIn: number | null;
  skipThresholdIn: number | null;
  lastUpdated: string | null;
}

/**
 * Snapshot of the WS90 / GW3000B rain signals that drive the SI bucket decision.
 * Returns null when HA is unconfigured or the fetch fails — callers degrade gracefully.
 */
export async function fetchRainSnapshot(
  overrides?: { baseUrl?: string; token?: string },
): Promise<RainSnapshot | null> {
  const config = resolveHaConfig(overrides);
  if (!config) return null;
  const entityIds = [
    'sensor.gw3000b_daily_rain_piezo',
    'sensor.gw3000b_24h_rain_piezo',
    'sensor.rainfall_intensity',
    'input_number.irrigation_ws90_credited_rain',
    'input_number.irrigation_rain_skip_threshold',
  ];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const states = await Promise.all(
      entityIds.map(async (eid) => {
        const res = await fetch(`${config.baseUrl}/api/states/${eid}`, {
          headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
          signal: controller.signal,
        });
        if (!res.ok) return { eid, data: null as null | { state?: string; last_updated?: string } };
        const data = (await res.json()) as { state?: string; last_updated?: string };
        return { eid, data };
      }),
    );
    clearTimeout(timer);
    const byId = Object.fromEntries(states.map((s) => [s.eid, s.data]));
    const num = (eid: string): number | null => {
      const raw = byId[eid]?.state;
      if (raw == null) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    };
    const lastUpdated = (byId['sensor.gw3000b_daily_rain_piezo']?.last_updated) ?? null;
    return {
      dailyRainIn: num('sensor.gw3000b_daily_rain_piezo'),
      rain24hIn: num('sensor.gw3000b_24h_rain_piezo'),
      rainfallIntensity: byId['sensor.rainfall_intensity']?.state ?? null,
      ws90CreditedRainIn: num('input_number.irrigation_ws90_credited_rain'),
      skipThresholdIn: num('input_number.irrigation_rain_skip_threshold'),
      lastUpdated,
    };
  } catch {
    return null;
  }
}
