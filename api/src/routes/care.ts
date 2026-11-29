import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { careSchedules, plantTemplates } from '../db/schema.js';
import { eq, and, or, isNull } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { parsePagination, stripImmutableFields } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

const parseJsonArray = (raw: unknown): string[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
};

const careRoutes: FastifyPluginAsync = async (fastify) => {
  // All care schedules (built-in + user's)
  fastify.get('/care-schedules', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;

    const results = await db.select({
      care: careSchedules,
      plant: {
        id: plantTemplates.id,
        name: plantTemplates.name,
        emoji: plantTemplates.emoji,
        category: plantTemplates.category,
        isPerennial: plantTemplates.isPerennial,
      },
    })
    .from(careSchedules)
    .leftJoin(plantTemplates, eq(careSchedules.plantTemplateId, plantTemplates.id))
    .where(or(isNull(careSchedules.userId), eq(careSchedules.userId, userId)));

    let filtered = results.map(r => ({
      ...r.care,
      detailedSteps: parseJsonArray(r.care.detailedStepsJson),
      plant: r.plant,
    }));

    if (query.month) filtered = filtered.filter(c => c.month === parseInt(query.month));
    if (query.careType) filtered = filtered.filter(c => c.careType === query.careType);
    if (query.plantTemplateId) filtered = filtered.filter(c => c.plantTemplateId === parseInt(query.plantTemplateId));

    // "This month" view
    if (query.thisMonth === 'true') {
      const currentMonth = new Date().getMonth() + 1;
      filtered = filtered.filter(c => c.month === currentMonth);
    }

    const sorted = filtered.sort((a, b) => a.month - b.month);
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1\u2013500 and offset must be \u2265 0' });
    const total = sorted.length;
    return { total, limit: page.limit, offset: page.offset, data: sorted.slice(page.offset, page.offset + page.limit) };
  });

  fastify.post('/care-schedules', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof careSchedules.$inferInsert>;
    if (!body.plantTemplateId) return reply.status(400).send({ error: 'plantTemplateId is required' });
    if (!body.careType) return reply.status(400).send({ error: 'careType is required' });
    const [entry] = await db.insert(careSchedules).values({
      ...body,
      userId,
    } as any).returning();
    auditMutation(request, 'create', 'care-schedule', entry.id);
    reply.status(201);
    return entry;
  });

  fastify.patch('/care-schedules/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof careSchedules.$inferInsert>;

    const existing = await db.select().from(careSchedules)
      .where(eq(careSchedules.id, parseInt(id)));
    if (!existing[0]) return reply.status(404).send({ error: 'Care schedule not found' });
    if (existing[0].userId === null) return reply.status(403).send({ error: 'Cannot edit built-in care schedules' });
    if (existing[0].userId !== userId) return reply.status(404).send({ error: 'Care schedule not found' });

    const [updated] = await db.update(careSchedules)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(careSchedules.id, parseInt(id)), eq(careSchedules.userId, userId)))
      .returning();
    auditMutation(request, 'update', 'care-schedule', parseInt(id));
    return updated;
  });

  fastify.delete('/care-schedules/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const existing = await db.select().from(careSchedules)
      .where(eq(careSchedules.id, parseInt(id)));
    if (!existing[0]) return reply.status(404).send({ error: 'Care schedule not found' });
    if (existing[0]?.userId === null) return reply.status(403).send({ error: 'Cannot delete built-in care schedules' });
    if (existing[0].userId !== userId) return reply.status(404).send({ error: 'Care schedule not found' });

    await db.delete(careSchedules)
      .where(and(eq(careSchedules.id, parseInt(id)), eq(careSchedules.userId, userId)));
    auditMutation(request, 'delete', 'care-schedule', parseInt(id));
    reply.status(204).send();
  });
};

export default careRoutes;
