import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { observations, plantings, plantTemplates } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt, parsePagination } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

const observationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/observations', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;

    const results = await db.select({
      obs: observations,
      plant: { name: plantTemplates.name, emoji: plantTemplates.emoji },
    })
    .from(observations)
    .leftJoin(plantings, eq(observations.plantingId, plantings.id))
    .leftJoin(plantTemplates, eq(plantings.plantTemplateId, plantTemplates.id))
    .where(eq(observations.userId, userId))
    .orderBy(desc(observations.observationDate));

    let filtered = results.map(r => ({
      ...r.obs,
      tags: JSON.parse(r.obs.tagsJson ?? '[]'),
      photoUrls: JSON.parse(r.obs.photoUrlsJson ?? '[]'),
      plant: r.plant,
    }));

    if (query.gardenId) filtered = filtered.filter(o => o.gardenId === parseInt(query.gardenId));
    if (query.tag) filtered = filtered.filter(o => o.tags.includes(query.tag));
    if (query.plantingId) filtered = filtered.filter(o => o.plantingId === parseInt(query.plantingId));
    if (query.varietyId) filtered = filtered.filter(o => o.varietyId === parseInt(query.varietyId));
    if (query.parcelId) filtered = filtered.filter(o => o.parcelId === parseInt(query.parcelId));
    if (query.zoneId) filtered = filtered.filter(o => o.zoneId === parseInt(query.zoneId));

    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1–500 and offset must be ≥ 0' });
    const total = filtered.length;
    return { total, limit: page.limit, offset: page.offset, data: filtered.slice(page.offset, page.offset + page.limit) };
  });

  fastify.post('/observations', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown> & {
      tags?: string[];
      photoUrls?: string[];
    };

    if (!body.gardenId) return reply.status(400).send({ error: 'gardenId is required' });
    if (!body.observedAt) return reply.status(400).send({ error: 'observedAt is required' });

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) {
      return reply.status(400).send({ error: 'varietyId must be an integer' });
    }
    const parcelId = body.parcelId !== undefined ? asInt(body.parcelId) : undefined;
    if (body.parcelId !== undefined && parcelId === null) {
      return reply.status(400).send({ error: 'parcelId must be an integer' });
    }
    const zoneId = body.zoneId !== undefined ? asInt(body.zoneId) : undefined;
    if (body.zoneId !== undefined && zoneId === null) {
      return reply.status(400).send({ error: 'zoneId must be an integer' });
    }

    const { tags, photoUrls, ...rest } = body;

    const [obs] = await db.insert(observations).values({
      ...(rest as Partial<typeof observations.$inferInsert>),
      ...(varietyId !== undefined ? { varietyId } : {}),
      ...(parcelId !== undefined ? { parcelId } : {}),
      ...(zoneId !== undefined ? { zoneId } : {}),
      userId,
      tagsJson: JSON.stringify(tags ?? []),
      photoUrlsJson: JSON.stringify(photoUrls ?? []),
    } as any).returning();

    auditMutation(request, 'create', 'observation', obs.id);
    reply.status(201);
    return { ...obs, tags: JSON.parse(obs.tagsJson), photoUrls: JSON.parse(obs.photoUrlsJson) };
  });

  fastify.patch('/observations/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown> & { tags?: string[]; photoUrls?: string[] };
    const { tags, photoUrls, ...rest } = body;

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) {
      return reply.status(400).send({ error: 'varietyId must be an integer' });
    }
    const parcelId = body.parcelId !== undefined ? asInt(body.parcelId) : undefined;
    if (body.parcelId !== undefined && parcelId === null) {
      return reply.status(400).send({ error: 'parcelId must be an integer' });
    }
    const zoneId = body.zoneId !== undefined ? asInt(body.zoneId) : undefined;
    if (body.zoneId !== undefined && zoneId === null) {
      return reply.status(400).send({ error: 'zoneId must be an integer' });
    }

    const patch: Record<string, unknown> = { ...rest, updatedAt: new Date().toISOString() };
    if (varietyId !== undefined) patch.varietyId = varietyId;
    if (parcelId !== undefined) patch.parcelId = parcelId;
    if (zoneId !== undefined) patch.zoneId = zoneId;
    if (tags !== undefined) patch.tagsJson = JSON.stringify(tags);
    if (photoUrls !== undefined) patch.photoUrlsJson = JSON.stringify(photoUrls);

    const [updated] = await db.update(observations)
      .set(patch as Partial<typeof observations.$inferInsert>)
      .where(and(eq(observations.id, parseInt(id)), eq(observations.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Observation not found' });
    auditMutation(request, 'update', 'observation', parseInt(id));
    return { ...updated, tags: JSON.parse(updated.tagsJson), photoUrls: JSON.parse(updated.photoUrlsJson) };
  });

  fastify.delete('/observations/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(observations)
      .where(and(eq(observations.id, parseInt(id)), eq(observations.userId, userId)));
    auditMutation(request, 'delete', 'observation', parseInt(id));
    reply.status(204).send();
  });
};

export default observationsRoutes;
