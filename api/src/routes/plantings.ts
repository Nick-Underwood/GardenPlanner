import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { plantings, plantTemplates } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';
import { badRequest } from '../lib/errors.js';

const plantingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/gardens/:gardenId/plantings', async (request) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const query = request.query as Record<string, string>;

    let result = await db.select({
      planting: plantings,
      plant: {
        id: plantTemplates.id,
        name: plantTemplates.name,
        emoji: plantTemplates.emoji,
        cropFamily: plantTemplates.cropFamily,
        category: plantTemplates.category,
        slug: plantTemplates.slug,
      },
    })
    .from(plantings)
    .leftJoin(plantTemplates, eq(plantings.plantTemplateId, plantTemplates.id))
    .where(and(eq(plantings.gardenId, parseInt(gardenId)), eq(plantings.userId, userId)));

    if (query.status) {
      result = result.filter(r => r.planting.status === query.status);
    }
    if (query.year) {
      result = result.filter(r => r.planting.seasonYear === parseInt(query.year));
    }
    if (query.varietyId) {
      result = result.filter(r => r.planting.varietyId === parseInt(query.varietyId));
    }

    return result.map(r => ({ ...r.planting, plant: r.plant }));
  });

  fastify.post('/gardens/:gardenId/plantings', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const body = request.body as Record<string, unknown>;

    const plantTemplateId = asInt(body.plantTemplateId);
    if (!plantTemplateId || plantTemplateId <= 0) {
      return badRequest(reply, 'plantTemplateId is required and must be a positive integer');
    }
    const row = asInt(body.row);
    const col = asInt(body.col);
    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (row === null || row < 0) return badRequest(reply, 'row is required and must be a non-negative integer');
    if (col === null || col < 0) return badRequest(reply, 'col is required and must be a non-negative integer');
    if (body.varietyId !== undefined && varietyId === null) {
      return badRequest(reply, 'varietyId must be an integer');
    }

    const [planting] = await db.insert(plantings).values({
      ...(body as Partial<typeof plantings.$inferInsert>),
      plantTemplateId,
      row,
      col,
      ...(varietyId !== undefined ? { varietyId } : {}),
      gardenId: parseInt(gardenId),
      userId,
    } as any).returning();

    auditMutation(request, 'create', 'planting', planting.id);
    reply.status(201);
    return planting;
  });

  fastify.patch('/plantings/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof plantings.$inferInsert>;

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) {
      return badRequest(reply, 'varietyId must be an integer');
    }

    const [updated] = await db.update(plantings)
      .set({
        ...body,
        ...(varietyId !== undefined ? { varietyId } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(plantings.id, parseInt(id)), eq(plantings.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Planting not found' });
    auditMutation(request, 'update', 'planting', parseInt(id));
    return updated;
  });

  fastify.delete('/plantings/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const plantingId = parseInt((request.params as { id: string }).id);
    await db.delete(plantings)
      .where(and(eq(plantings.id, plantingId), eq(plantings.userId, userId)));
    auditMutation(request, 'delete', 'planting', plantingId);
    reply.status(204).send();
  });
};

export default plantingsRoutes;
