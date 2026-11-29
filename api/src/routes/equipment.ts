import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { equipment, maintenanceRecords, maintenanceSchedules } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { stripImmutableFields } from '../lib/validate.js';

type HomeboxItem = {
  id: string;
  name: string;
  description?: string;
  manufacturer?: string;
  modelNumber?: string;
  serialNumber?: string;
  quantity?: number;
  purchasePrice?: number | string;
  purchaseTime?: string;
  notes?: string;
  location?: { name?: string | null } | null;
  tags?: Array<{ name?: string | null }>;
};

type HomeboxListResponse = {
  items: HomeboxItem[];
  page: number;
  pageSize: number;
  total: number;
};

type EquipmentCapability =
  | 'canMow'
  | 'canCollectClippings'
  | 'canDethatch'
  | 'canSweep'
  | 'canAerate'
  | 'canTow'
  | 'canMulch'
  | 'canStripe';

const KNOWN_CAPABILITIES = new Set<EquipmentCapability>([
  'canMow',
  'canCollectClippings',
  'canDethatch',
  'canSweep',
  'canAerate',
  'canTow',
  'canMulch',
  'canStripe',
]);

function safeJsonArray(input: string | null | undefined): string[] {
  if (!input || !input.trim()) return [];
  try {
    const parsed = JSON.parse(input);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  } catch {
    return [];
  }
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function normalizeCapabilities(values: unknown): EquipmentCapability[] {
  const input = Array.isArray(values)
    ? values
    : typeof values === 'string'
      ? safeJsonArray(values)
      : [];

  const normalized = uniqueStrings(input.filter((v): v is string => typeof v === 'string'));
  return normalized.filter((cap): cap is EquipmentCapability => KNOWN_CAPABILITIES.has(cap as EquipmentCapability));
}

function normalizeStringArray(values: unknown): string[] {
  if (Array.isArray(values)) {
    return uniqueStrings(values.filter((v): v is string => typeof v === 'string'));
  }
  if (typeof values === 'string') {
    return uniqueStrings(safeJsonArray(values));
  }
  return [];
}

function parseOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function inferCutWidthInches(...input: Array<string | undefined>): number | null {
  const text = input.filter(Boolean).join(' ').toLowerCase();
  const match = text.match(/(\d{2,3})(?:\s|-)?(?:in|inch|inches|\")/);
  if (!match) return null;
  const width = Number.parseInt(match[1], 10);
  return Number.isFinite(width) ? width : null;
}

function detectEquipmentProfile(item: HomeboxItem) {
  const tags = (item.tags ?? []).map(t => (t.name ?? '').toLowerCase());
  const haystack = [item.name, item.description, item.location?.name, ...tags]
    .map(v => (v ?? '').toLowerCase())
    .join(' ');

  let category = 'other';
  let equipmentType: 'machine' | 'attachment' | 'implement' | 'tool' = 'tool';
  let mowerType = 'other';
  let attachmentType = 'other';
  const capabilities: EquipmentCapability[] = [];

  if (haystack.includes('mower') || haystack.includes('deck') || haystack.includes('zero turn') || haystack.includes('ride-on')) {
    category = 'mower';
    equipmentType = 'machine';
    capabilities.push('canMow');
  }

  if (haystack.includes('tractor') || haystack.includes('lawn tractor')) {
    category = 'tractor';
    equipmentType = 'machine';
    capabilities.push('canTow');
  }

  if (haystack.includes('zero turn')) mowerType = 'zero_turn';
  else if (haystack.includes('walk behind') || haystack.includes('push mower')) mowerType = 'walk_behind';
  else if (haystack.includes('robot') || haystack.includes('robotic')) mowerType = 'robotic';
  else if (category === 'mower' || category === 'tractor') mowerType = 'riding';

  if (haystack.includes('bagger')) {
    equipmentType = 'attachment';
    attachmentType = 'bagger';
    capabilities.push('canCollectClippings');
  }
  if (haystack.includes('dethatch')) {
    equipmentType = 'attachment';
    attachmentType = 'dethatcher';
    capabilities.push('canDethatch');
  }
  if (haystack.includes('aerat')) {
    equipmentType = 'attachment';
    attachmentType = 'aerator';
    capabilities.push('canAerate');
  }
  if (haystack.includes('sweep')) {
    equipmentType = 'attachment';
    attachmentType = 'sweeper';
    capabilities.push('canSweep');
  }
  if (haystack.includes('spreader')) {
    equipmentType = 'attachment';
    attachmentType = 'spreader';
  }
  if (haystack.includes('sprayer')) {
    equipmentType = 'attachment';
    attachmentType = 'sprayer';
  }
  if (haystack.includes('roller')) {
    equipmentType = 'attachment';
    attachmentType = 'roller';
  }
  if (haystack.includes('deck')) {
    equipmentType = 'attachment';
    attachmentType = 'deck';
    capabilities.push('canMow');
  }
  if (haystack.includes('trailer') || haystack.includes('cart')) {
    category = 'trailer';
    equipmentType = 'attachment';
    attachmentType = 'trailer';
  }

  if (haystack.includes('mulch')) capabilities.push('canMulch');
  if (haystack.includes('stripe')) capabilities.push('canStripe');

  if (category === 'other') {
    if (haystack.includes('tiller')) category = 'tiller';
    else if (haystack.includes('trimmer')) category = 'trimmer';
    else if (haystack.includes('chain') || haystack.includes('saw') || haystack.includes('drill') || haystack.includes('power tool')) category = 'power_tool';
    else if (haystack.includes('rake') || haystack.includes('shovel') || haystack.includes('hoe') || haystack.includes('hand tool')) category = 'hand_tool';
  }

  return {
    category,
    equipmentType,
    mowerType,
    attachmentType,
    capabilities: uniqueStrings(capabilities) as EquipmentCapability[],
    cutWidthInches: inferCutWidthInches(item.name, item.description, item.notes),
  };
}

function normalizeEquipmentWrite(body: Record<string, unknown>, mode: 'create' | 'update') {
  const normalized = { ...body } as Record<string, unknown>;

  const hasCapabilities = Object.prototype.hasOwnProperty.call(normalized, 'capabilities')
    || Object.prototype.hasOwnProperty.call(normalized, 'capabilitiesJson');
  const hasCompatibleWith = Object.prototype.hasOwnProperty.call(normalized, 'compatibleWith')
    || Object.prototype.hasOwnProperty.call(normalized, 'compatibleWithJson');
  const purchaseCost = parseOptionalNumber(normalized.purchaseCost);

  if (purchaseCost !== null && normalized.purchasePriceUsd === undefined) {
    normalized.purchasePriceUsd = purchaseCost;
  }

  if (mode === 'create' || hasCapabilities) {
    const capabilities = normalizeCapabilities(normalized.capabilities ?? normalized.capabilitiesJson);
    normalized.capabilitiesJson = JSON.stringify(capabilities);
  }
  if (mode === 'create' || hasCompatibleWith) {
    const compatibleWith = normalizeStringArray(normalized.compatibleWith ?? normalized.compatibleWithJson);
    normalized.compatibleWithJson = JSON.stringify(compatibleWith);
  }
  if (mode === 'create' || Object.prototype.hasOwnProperty.call(normalized, 'cutWidthInches')) {
    normalized.cutWidthInches = parseOptionalNumber(normalized.cutWidthInches);
  }
  if (mode === 'create' || Object.prototype.hasOwnProperty.call(normalized, 'hopperCapacityCuFt')) {
    normalized.hopperCapacityCuFt = parseOptionalNumber(normalized.hopperCapacityCuFt);
  }
  if (mode === 'create' || Object.prototype.hasOwnProperty.call(normalized, 'maxTowWeightLbs')) {
    normalized.maxTowWeightLbs = parseOptionalNumber(normalized.maxTowWeightLbs);
  }
  if (mode === 'create' || Object.prototype.hasOwnProperty.call(normalized, 'speedMph')) {
    normalized.speedMph = parseOptionalNumber(normalized.speedMph);
  }

  delete normalized.capabilities;
  delete normalized.compatibleWith;
  delete normalized.purchaseCost;

  return normalized;
}

function serializeEquipmentRow(row: Record<string, unknown>) {
  return {
    ...row,
    purchaseCost: (row.purchasePriceUsd as number | null | undefined) ?? null,
    capabilities: safeJsonArray(row.capabilitiesJson as string | null | undefined),
    compatibleWith: safeJsonArray(row.compatibleWithJson as string | null | undefined),
  };
}

function normalizeHomeboxBaseUrl(url: string) {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed.endsWith('/api') ? trimmed.slice(0, -4) : trimmed;
}

function parsePurchasePrice(value?: number | string) {
  if (value === undefined || value === null) return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function fetchAllHomeboxItems(baseUrl: string, token: string, q?: string) {
  const pageSize = 200;
  let page = 1;
  let total = 0;
  const items: HomeboxItem[] = [];

  do {
    const url = new URL(`${baseUrl}/api/v1/items`);
    url.searchParams.set('page', String(page));
    url.searchParams.set('pageSize', String(pageSize));
    if (q && q.trim()) url.searchParams.set('q', q.trim());

    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Homebox request failed (${response.status}): ${body.slice(0, 300)}`);
    }

    const payload = await response.json() as HomeboxListResponse;
    items.push(...(payload.items ?? []));
    total = payload.total ?? items.length;
    page += 1;
  } while (items.length < total);

  return items;
}

const equipmentRoutes: FastifyPluginAsync = async (fastify) => {

  // ── Equipment Registry ────────────────────────────────────────────────────

  fastify.get('/equipment', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(equipment)
      .where(eq(equipment.userId, userId))
      .orderBy(equipment.name);
    if (query.category) rows = rows.filter(r => r.category === query.category);
    if (query.condition) rows = rows.filter(r => r.condition === query.condition);
    if (query.capability) rows = rows.filter(r => safeJsonArray(r.capabilitiesJson).includes(query.capability));
    return rows.map((row) => serializeEquipmentRow(row as Record<string, unknown>));
  });

  fastify.get('/equipment/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [item] = await db.select().from(equipment)
      .where(and(eq(equipment.id, parseInt(id)), eq(equipment.userId, userId)));
    if (!item) return reply.status(404).send({ error: 'Equipment not found' });
    return serializeEquipmentRow(item as Record<string, unknown>);
  });

  fastify.post('/equipment', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;
    const normalized = normalizeEquipmentWrite(body, 'create');
    const [item] = await db.insert(equipment).values({
      ...normalized,
      userId,
    } as any).returning();
    reply.status(201);
    return serializeEquipmentRow(item as Record<string, unknown>);
  });

  fastify.patch('/equipment/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;
    const normalized = normalizeEquipmentWrite(body, 'update');
    const [updated] = await db.update(equipment)
      .set({ ...stripImmutableFields(normalized), updatedAt: new Date().toISOString() })
      .where(and(eq(equipment.id, parseInt(id)), eq(equipment.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Equipment not found' });
    return serializeEquipmentRow(updated as Record<string, unknown>);
  });

  fastify.delete('/equipment/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(equipment)
      .where(and(eq(equipment.id, parseInt(id)), eq(equipment.userId, userId)));
    reply.status(204).send();
  });

  // ── Homebox Integration (Tools/Equipment import) ────────────────────────

  fastify.post('/integrations/homebox/test', async (request, reply) => {
    const body = request.body as { baseUrl?: string; token?: string } | undefined;
    const baseUrlRaw = body?.baseUrl ?? process.env.HOMEBOX_URL;
    const token = body?.token ?? process.env.HOMEBOX_TOKEN;

    if (!baseUrlRaw || !token) {
      return reply.status(400).send({
        error: 'Missing Homebox config. Provide baseUrl/token in body or set HOMEBOX_URL and HOMEBOX_TOKEN.',
      });
    }

    const baseUrl = normalizeHomeboxBaseUrl(baseUrlRaw);

    const statusResponse = await fetch(`${baseUrl}/api/v1/status`);
    if (!statusResponse.ok) {
      return reply.status(502).send({ error: `Homebox status check failed (${statusResponse.status}).` });
    }

    const authProbeResponse = await fetch(`${baseUrl}/api/v1/items?page=1&pageSize=1`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!authProbeResponse.ok) {
      const bodyText = await authProbeResponse.text();
      return reply.status(401).send({
        error: `Homebox auth failed (${authProbeResponse.status}).`,
        details: bodyText.slice(0, 300),
      });
    }
    const probe = await authProbeResponse.json() as { total?: number };
    return {
      ok: true,
      baseUrl,
      reachable: true,
      sampleTotalItems: probe.total ?? null,
    };
  });

  fastify.post('/integrations/homebox/sync', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as { baseUrl?: string; token?: string; q?: string; dryRun?: boolean } | undefined;
    const baseUrlRaw = body?.baseUrl ?? process.env.HOMEBOX_URL;
    const token = body?.token ?? process.env.HOMEBOX_TOKEN;
    const q = body?.q;
    const dryRun = body?.dryRun ?? false;

    if (!baseUrlRaw || !token) {
      return reply.status(400).send({
        error: 'Missing Homebox config. Provide baseUrl/token in body or set HOMEBOX_URL and HOMEBOX_TOKEN.',
      });
    }

    const baseUrl = normalizeHomeboxBaseUrl(baseUrlRaw);
    let homeboxItems: HomeboxItem[] = [];
    try {
      homeboxItems = await fetchAllHomeboxItems(baseUrl, token, q);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Homebox sync error';
      return reply.status(502).send({ error: message });
    }

    const existing = await db.select().from(equipment).where(eq(equipment.userId, userId));
    const existingBySerial = new Map(
      existing.filter(e => e.serialNumber && e.serialNumber.trim())
        .map(e => [e.serialNumber.trim().toLowerCase(), e]),
    );
    const existingByNameModel = new Map(
      existing.map(e => [`${e.name}|${e.make}|${e.model}`.toLowerCase(), e]),
    );

    let created = 0;
    let updated = 0;
    const skipped: string[] = [];

    for (const item of homeboxItems) {
      if (!item.name?.trim()) {
        skipped.push(item.id);
        continue;
      }

      const profile = detectEquipmentProfile(item);
      const mapped = {
        userId,
        name: item.name.trim(),
        category: profile.category,
        equipmentType: profile.equipmentType,
        mowerType: profile.mowerType,
        attachmentType: profile.attachmentType,
        make: item.manufacturer?.trim() ?? '',
        model: item.modelNumber?.trim() ?? '',
        serialNumber: item.serialNumber?.trim() ?? '',
        purchaseDate: item.purchaseTime ? item.purchaseTime.slice(0, 10) : null,
        purchasePriceUsd: parsePurchasePrice(item.purchasePrice),
        cutWidthInches: profile.cutWidthInches,
        capabilitiesJson: JSON.stringify(profile.capabilities),
        compatibleWithJson: '[]',
        homeboxItemId: item.id,
        sourceSystem: 'homebox',
        storageLocation: item.location?.name?.trim() ?? '',
        condition: 'good',
        notes: [
          item.notes?.trim(),
          item.description?.trim(),
          `Homebox item id: ${item.id}`,
          item.quantity !== undefined ? `Homebox quantity: ${item.quantity}` : undefined,
        ].filter(Boolean).join('\n\n'),
      };

      const serialKey = mapped.serialNumber.toLowerCase();
      const modelKey = `${mapped.name}|${mapped.make}|${mapped.model}`.toLowerCase();
      const found =
        (serialKey ? existingBySerial.get(serialKey) : undefined)
        ?? existingByNameModel.get(modelKey);

      if (!found) {
        created += 1;
        if (!dryRun) {
          const [inserted] = await db.insert(equipment).values(mapped as any).returning();
          if (inserted.serialNumber.trim()) {
            existingBySerial.set(inserted.serialNumber.trim().toLowerCase(), inserted);
          }
          existingByNameModel.set(`${inserted.name}|${inserted.make}|${inserted.model}`.toLowerCase(), inserted);
        }
        continue;
      }

      updated += 1;
      if (!dryRun) {
        const [nextRow] = await db.update(equipment)
          .set({ ...mapped, updatedAt: new Date().toISOString() } as any)
          .where(and(eq(equipment.id, found.id), eq(equipment.userId, userId)))
          .returning();

        if (nextRow.serialNumber.trim()) {
          existingBySerial.set(nextRow.serialNumber.trim().toLowerCase(), nextRow);
        }
        existingByNameModel.set(`${nextRow.name}|${nextRow.make}|${nextRow.model}`.toLowerCase(), nextRow);
      }
    }

    reply.status(200);
    return {
      ok: true,
      dryRun,
      sourceCount: homeboxItems.length,
      created,
      updated,
      skipped: skipped.length,
      query: q ?? null,
    };
  });

  // ── Maintenance Records (service history) ─────────────────────────────────

  fastify.get('/equipment/:id/maintenance', async (request) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const rows = await db.select().from(maintenanceRecords)
      .where(and(eq(maintenanceRecords.equipmentId, parseInt(id)), eq(maintenanceRecords.userId, userId)))
      .orderBy(desc(maintenanceRecords.serviceDate));
    return rows;
  });

  fastify.get('/maintenance/records', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(maintenanceRecords)
      .where(eq(maintenanceRecords.userId, userId))
      .orderBy(desc(maintenanceRecords.serviceDate));
    if (query.equipmentId) rows = rows.filter(r => r.equipmentId === parseInt(query.equipmentId));
    if (query.serviceType) rows = rows.filter(r => r.serviceType === query.serviceType);
    return rows;
  });

  fastify.post('/maintenance/records', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof maintenanceRecords.$inferInsert>;
    const record = db.transaction((tx) => {
      const record = tx.insert(maintenanceRecords).values({
        ...body,
        userId,
      } as any).returning().get();

      if (body.hoursAtService !== undefined && body.equipmentId) {
        tx.update(equipment)
          .set({ hoursUsed: body.hoursAtService, updatedAt: new Date().toISOString() })
          .where(and(eq(equipment.id, body.equipmentId), eq(equipment.userId, userId)))
          .run();
      }

      return record;
    });

    reply.status(201);
    return record;
  });

  fastify.patch('/maintenance/records/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof maintenanceRecords.$inferInsert>;
    const [updated] = await db.update(maintenanceRecords)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(maintenanceRecords.id, parseInt(id)), eq(maintenanceRecords.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Maintenance record not found' });
    return updated;
  });

  fastify.delete('/maintenance/records/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(maintenanceRecords)
      .where(and(eq(maintenanceRecords.id, parseInt(id)), eq(maintenanceRecords.userId, userId)));
    reply.status(204).send();
  });

  // ── Maintenance Schedules (recurring reminders) ───────────────────────────

  fastify.get('/equipment/:id/schedules', async (request) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    return db.select().from(maintenanceSchedules)
      .where(and(eq(maintenanceSchedules.equipmentId, parseInt(id)), eq(maintenanceSchedules.userId, userId)));
  });

  fastify.get('/maintenance/schedules', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(maintenanceSchedules)
      .where(eq(maintenanceSchedules.userId, userId));
    if (query.equipmentId) rows = rows.filter(r => r.equipmentId === parseInt(query.equipmentId));
    // Filter by overdue if requested
    if (query.overdue) {
      const today = new Date().toISOString().slice(0, 10);
      rows = rows.filter(r => r.nextDueDate && r.nextDueDate <= today);
    }
    return rows;
  });

  fastify.post('/maintenance/schedules', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof maintenanceSchedules.$inferInsert>;
    const [schedule] = await db.insert(maintenanceSchedules).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return schedule;
  });

  fastify.patch('/maintenance/schedules/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof maintenanceSchedules.$inferInsert>;
    const [updated] = await db.update(maintenanceSchedules)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(maintenanceSchedules.id, parseInt(id)), eq(maintenanceSchedules.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Schedule not found' });
    return updated;
  });

  fastify.delete('/maintenance/schedules/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(maintenanceSchedules)
      .where(and(eq(maintenanceSchedules.id, parseInt(id)), eq(maintenanceSchedules.userId, userId)));
    reply.status(204).send();
  });
};

export default equipmentRoutes;
