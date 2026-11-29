import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { harvestLog, plantTemplates, gardens } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt, asFloat, asDate, parsePagination } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';
import { badRequest } from '../lib/errors.js';

const harvestRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/harvest', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;

    const results = await db.select({
      entry: harvestLog,
      plant: {
        name: plantTemplates.name,
        emoji: plantTemplates.emoji,
        category: plantTemplates.category,
        cropFamily: plantTemplates.cropFamily,
      },
      garden: { name: gardens.name },
    })
    .from(harvestLog)
    .leftJoin(plantTemplates, eq(harvestLog.plantTemplateId, plantTemplates.id))
    .leftJoin(gardens, eq(harvestLog.gardenId, gardens.id))
    .where(eq(harvestLog.userId, userId))
    .orderBy(desc(harvestLog.harvestDate));

    let filtered = results.map(r => ({ ...r.entry, plant: r.plant, garden: r.garden }));

    if (query.gardenId) filtered = filtered.filter(h => h.gardenId === parseInt(query.gardenId));
    if (query.plantTemplateId) filtered = filtered.filter(h => h.plantTemplateId === parseInt(query.plantTemplateId));
    if (query.varietyId) filtered = filtered.filter(h => h.varietyId === parseInt(query.varietyId));
    if (query.from) filtered = filtered.filter(h => h.harvestDate >= query.from);
    if (query.to) filtered = filtered.filter(h => h.harvestDate <= query.to);

    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1\u2013500 and offset must be \u2265 0' });
    const total = filtered.length;
    return { total, limit: page.limit, offset: page.offset, data: filtered.slice(page.offset, page.offset + page.limit) };
  });

  fastify.post('/harvest', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const gardenId = asInt(body.gardenId);
    if (!gardenId || gardenId <= 0) return badRequest(reply, 'gardenId is required and must be a positive integer');
    const plantTemplateId = asInt(body.plantTemplateId);
    if (!plantTemplateId || plantTemplateId <= 0) return badRequest(reply, 'plantTemplateId is required and must be a positive integer');
    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) return badRequest(reply, 'varietyId must be an integer');
    const harvestDate = asDate(body.harvestDate);
    if (!harvestDate) return badRequest(reply, 'harvestDate is required in YYYY-MM-DD format');
    const quantityValue = asFloat(body.quantityValue);
    if (body.quantityValue !== undefined && (quantityValue === undefined || quantityValue < 0)) {
      return badRequest(reply, 'quantityValue must be a non-negative number');
    }

    const [entry] = await db.insert(harvestLog).values({
      ...(body as Partial<typeof harvestLog.$inferInsert>),
      gardenId,
      plantTemplateId,
      ...(varietyId !== undefined ? { varietyId } : {}),
      harvestDate,
      ...(quantityValue !== undefined ? { quantityValue } : {}),
      userId,
    } as any).returning();
    auditMutation(request, 'create', 'harvest', entry.id);
    reply.status(201);
    return entry;
  });

  fastify.patch('/harvest/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof harvestLog.$inferInsert>;

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) return badRequest(reply, 'varietyId must be an integer');

    const [updated] = await db.update(harvestLog)
      .set({
        ...body,
        ...(varietyId !== undefined ? { varietyId } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(harvestLog.id, parseInt(id)), eq(harvestLog.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Entry not found' });
    auditMutation(request, 'update', 'harvest', parseInt(id));
    return updated;
  });

  fastify.delete('/harvest/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(harvestLog)
      .where(and(eq(harvestLog.id, parseInt(id)), eq(harvestLog.userId, userId)));
    auditMutation(request, 'delete', 'harvest', parseInt(id));
    reply.status(204).send();
  });

  // Stats endpoint
  fastify.get('/harvest/stats', async (request) => {
    const userId = resolveRequestUserId(request);

    const all = await db.select({
      entry: harvestLog,
      plant: { name: plantTemplates.name, emoji: plantTemplates.emoji, cropFamily: plantTemplates.cropFamily },
    })
    .from(harvestLog)
    .leftJoin(plantTemplates, eq(harvestLog.plantTemplateId, plantTemplates.id))
    .where(eq(harvestLog.userId, userId));

    // Aggregate by plant
    const byPlant = new Map<number, { name: string; emoji: string; cropFamily: string; totalLb: number; count: number; avgQuality: number }>();
    for (const { entry, plant } of all) {
      const key = entry.plantTemplateId ?? 0;
      const existing = byPlant.get(key) ?? { name: plant?.name ?? 'Unknown', emoji: plant?.emoji ?? '🌱', cropFamily: plant?.cropFamily ?? '', totalLb: 0, count: 0, avgQuality: 0 };
      // Normalize to lbs for aggregation
      let lbs = entry.quantityValue;
      if (entry.quantityUnit === 'oz') lbs /= 16;
      if (entry.quantityUnit === 'kg') lbs *= 2.205;
      if (entry.quantityUnit === 'g') lbs /= 453.6;
      existing.totalLb += lbs;
      existing.avgQuality = (existing.avgQuality * existing.count + entry.quality) / (existing.count + 1);
      existing.count++;
      byPlant.set(key, existing);
    }

    return {
      totalEntries: all.length,
      byPlant: Array.from(byPlant.entries()).map(([id, v]) => ({ plantTemplateId: id, ...v }))
        .sort((a, b) => b.totalLb - a.totalLb),
    };
  });
};

export default harvestRoutes;
