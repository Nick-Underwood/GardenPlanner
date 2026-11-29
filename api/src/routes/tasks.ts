import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { tasks, plantings, plantTemplates } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt, asBool, asDate, asSafeString, asSourceType, parsePagination } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

const TASK_CATEGORIES = new Set(['water', 'fertilize', 'prune', 'harvest', 'spray', 'plant', 'build', 'other']);
const TASK_FILTERS = new Set(['today', 'week', 'overdue']);

const tasksRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/tasks', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const gardenId = query.gardenId ? asInt(query.gardenId) : null;
    const varietyId = query.varietyId ? asInt(query.varietyId) : null;
    const parcelId = query.parcelId ? asInt(query.parcelId) : null;
    const zoneId = query.zoneId ? asInt(query.zoneId) : null;
    const done = query.done !== undefined ? asBool(query.done) : null;

    if (query.gardenId && gardenId === null) {
      return reply.status(400).send({ error: 'gardenId must be an integer' });
    }
    if (query.done !== undefined && done === null) {
      return reply.status(400).send({ error: 'done must be true or false' });
    }
    if (query.varietyId && varietyId === null) {
      return reply.status(400).send({ error: 'varietyId must be an integer' });
    }
    if (query.parcelId && parcelId === null) {
      return reply.status(400).send({ error: 'parcelId must be an integer' });
    }
    if (query.zoneId && zoneId === null) {
      return reply.status(400).send({ error: 'zoneId must be an integer' });
    }
    if (query.category && !TASK_CATEGORIES.has(query.category)) {
      return reply.status(400).send({ error: 'category is invalid' });
    }
    if (query.filter && !TASK_FILTERS.has(query.filter)) {
      return reply.status(400).send({ error: 'filter is invalid' });
    }

    let baseQuery = db.select({
      task: tasks,
      plant: {
        name: plantTemplates.name,
        emoji: plantTemplates.emoji,
      },
    })
    .from(tasks)
    .leftJoin(plantings, eq(tasks.plantingId, plantings.id))
    .leftJoin(plantTemplates, eq(plantings.plantTemplateId, plantTemplates.id))
    .where(eq(tasks.userId, userId))
    .$dynamic();

    const results = await baseQuery;

    let filtered = results.map(r => ({ ...r.task, plant: r.plant }));

    if (gardenId !== null) {
      filtered = filtered.filter(t => t.gardenId === gardenId);
    }
    if (done !== null) {
      filtered = filtered.filter(t => t.done === done);
    }
    if (varietyId !== null) {
      filtered = filtered.filter(t => t.varietyId === varietyId);
    }
    if (parcelId !== null) {
      filtered = filtered.filter(t => t.parcelId === parcelId);
    }
    if (zoneId !== null) {
      filtered = filtered.filter(t => t.zoneId === zoneId);
    }
    if (query.category) {
      filtered = filtered.filter(t => t.category === query.category);
    }

    const today = new Date().toISOString().slice(0, 10);
    if (query.filter === 'today') {
      filtered = filtered.filter(t => t.dueDate === today);
    } else if (query.filter === 'overdue') {
      filtered = filtered.filter(t => !t.done && t.dueDate && t.dueDate < today);
    } else if (query.filter === 'week') {
      const weekOut = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      filtered = filtered.filter(t => !t.done && t.dueDate && t.dueDate >= today && t.dueDate <= weekOut);
    }

    // Sort: overdue first, then by due date, then no-date
    filtered.sort((a, b) => {
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    });

    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1\u2013500 and offset must be \u2265 0' });
    const total = filtered.length;
    return { total, limit: page.limit, offset: page.offset, data: filtered.slice(page.offset, page.offset + page.limit) };
  });

  fastify.post('/tasks', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof tasks.$inferInsert>;
    const title = asSafeString(body.title, 180);
    const notes = asSafeString(body.notes, 2000);
    const category = body.category && TASK_CATEGORIES.has(body.category as string) ? body.category : undefined;
    const dueDate = asDate(body.dueDate);
    const priority = body.priority ? asInt(body.priority) : 2;
    const gardenId = asInt(body.gardenId);
    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    const parcelId = body.parcelId !== undefined ? asInt(body.parcelId) : undefined;
    const zoneId = body.zoneId !== undefined ? asInt(body.zoneId) : undefined;
    const sourceType = asSourceType(body.sourceType);
    const sourceRef = asSafeString(body.sourceRef, 180);
    const sourceContextJson = asSafeString(body.sourceContextJson, 4000);

    if (!title) return reply.status(400).send({ error: 'title is required' });
    if (!category) return reply.status(400).send({ error: 'category is invalid' });
    if (gardenId === null) return reply.status(400).send({ error: 'gardenId is required and must be an integer' });
    if (body.varietyId !== undefined && varietyId === null) return reply.status(400).send({ error: 'varietyId must be an integer' });
    if (body.parcelId !== undefined && parcelId === null) return reply.status(400).send({ error: 'parcelId must be an integer' });
    if (body.zoneId !== undefined && zoneId === null) return reply.status(400).send({ error: 'zoneId must be an integer' });
    if (dueDate === undefined) return reply.status(400).send({ error: 'dueDate must be in YYYY-MM-DD format' });
    if (!priority || priority < 1 || priority > 3) return reply.status(400).send({ error: 'priority must be 1, 2, or 3' });
    if (!sourceType) return reply.status(400).send({ error: 'sourceType is invalid' });
    if (sourceRef === undefined) return reply.status(400).send({ error: 'sourceRef must be a string with max 180 chars' });
    if (sourceContextJson === undefined) return reply.status(400).send({ error: 'sourceContextJson must be a string with max 4000 chars' });

    const [task] = await db.insert(tasks).values({
      ...body,
      title,
      notes: notes ?? '',
      gardenId,
      ...(varietyId !== undefined ? { varietyId } : {}),
      ...(parcelId !== undefined ? { parcelId } : {}),
      ...(zoneId !== undefined ? { zoneId } : {}),
      category,
      dueDate,
      priority: priority as 1 | 2 | 3,
      sourceType: sourceType as 'manual' | 'care' | 'guide' | 'calendar',
      sourceRef: sourceRef ?? '',
      sourceContextJson: sourceContextJson ?? '{}',
      userId,
    } as any).returning();
    auditMutation(request, 'create', 'task', task.id);
    reply.status(201);
    return task;
  });

  fastify.patch('/tasks/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof tasks.$inferInsert>;
    const taskId = asInt(id);

    if (taskId === null) return reply.status(400).send({ error: 'id must be an integer' });

    const patch: Partial<typeof tasks.$inferInsert> & { updatedAt: string } = { updatedAt: new Date().toISOString() };

    if (body.title !== undefined) {
      const title = asSafeString(body.title, 180);
      if (!title) return reply.status(400).send({ error: 'title must be a non-empty string' });
      patch.title = title;
    }
    if (body.notes !== undefined) {
      const notes = asSafeString(body.notes, 2000);
      if (notes === undefined) return reply.status(400).send({ error: 'notes must be a string with max 2000 chars' });
      patch.notes = notes;
    }
    if (body.category !== undefined) {
      if (!TASK_CATEGORIES.has(body.category as string)) return reply.status(400).send({ error: 'category is invalid' });
      patch.category = body.category;
    }
    if (body.priority !== undefined) {
      const priority = asInt(body.priority);
      if (!priority || priority < 1 || priority > 3) return reply.status(400).send({ error: 'priority must be 1, 2, or 3' });
      patch.priority = priority as 1 | 2 | 3;
    }
    if (body.sourceType !== undefined) {
      const sourceType = asSourceType(body.sourceType);
      if (!sourceType) return reply.status(400).send({ error: 'sourceType is invalid' });
      patch.sourceType = sourceType as 'manual' | 'care' | 'guide' | 'calendar';
    }
    if (body.sourceRef !== undefined) {
      const sourceRef = asSafeString(body.sourceRef, 180);
      if (sourceRef === undefined) return reply.status(400).send({ error: 'sourceRef must be a string with max 180 chars' });
      patch.sourceRef = sourceRef;
    }
    if (body.sourceContextJson !== undefined) {
      const sourceContextJson = asSafeString(body.sourceContextJson, 4000);
      if (sourceContextJson === undefined) return reply.status(400).send({ error: 'sourceContextJson must be a string with max 4000 chars' });
      patch.sourceContextJson = sourceContextJson;
    }
    if (body.dueDate !== undefined) {
      const dueDate = asDate(body.dueDate);
      if (dueDate === undefined) return reply.status(400).send({ error: 'dueDate must be in YYYY-MM-DD format' });
      patch.dueDate = dueDate;
    }
    if (body.done !== undefined) {
      const done = asBool(body.done);
      if (done === null) return reply.status(400).send({ error: 'done must be true or false' });
      patch.done = done;
      if (done && !body.doneDate) {
        patch.doneDate = new Date().toISOString().slice(0, 10);
      }
    }
    if (body.doneDate !== undefined) {
      const doneDate = asDate(body.doneDate);
      if (doneDate === undefined) return reply.status(400).send({ error: 'doneDate must be in YYYY-MM-DD format' });
      patch.doneDate = doneDate;
    }
    if (body.varietyId !== undefined) {
      const varietyId = asInt(body.varietyId);
      if (varietyId === null) return reply.status(400).send({ error: 'varietyId must be an integer' });
      patch.varietyId = varietyId;
    }
    if (body.parcelId !== undefined) {
      const parcelId = asInt(body.parcelId);
      if (parcelId === null) return reply.status(400).send({ error: 'parcelId must be an integer' });
      patch.parcelId = parcelId;
    }
    if (body.zoneId !== undefined) {
      const zoneId = asInt(body.zoneId);
      if (zoneId === null) return reply.status(400).send({ error: 'zoneId must be an integer' });
      patch.zoneId = zoneId;
    }

    const [updated] = await db.update(tasks)
      .set(patch)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Task not found' });
    auditMutation(request, 'update', 'task', taskId);
    return updated;
  });

  fastify.delete('/tasks/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const taskId = asInt(id);
    if (taskId === null) return reply.status(400).send({ error: 'id must be an integer' });

    await db.delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
    auditMutation(request, 'delete', 'task', taskId);
    reply.status(204).send();
  });

  // Bulk create tasks (e.g. from succession schedule generation)
  fastify.post('/tasks/bulk', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Array<Partial<typeof tasks.$inferInsert>>;
    const now = new Date().toISOString();
    const validated: Array<Partial<typeof tasks.$inferInsert>> = [];
    for (let index = 0; index < body.length; index++) {
      const t = body[index]!;
      const title = asSafeString(t.title, 180);
      const notes = asSafeString(t.notes, 2000);
      const sourceType = asSourceType(t.sourceType);
      const sourceRef = asSafeString(t.sourceRef, 180);
      const sourceContextJson = asSafeString(t.sourceContextJson, 4000);
      const dueDate = asDate(t.dueDate);
      const priority = t.priority ? asInt(t.priority) : 2;
      const gardenId = asInt(t.gardenId);
      const varietyId = t.varietyId !== undefined ? asInt(t.varietyId) : undefined;

      if (!title) return reply.status(400).send({ error: `tasks[${index}].title is required` });
      if (!gardenId) return reply.status(400).send({ error: `tasks[${index}].gardenId is required` });
      if (!sourceType) return reply.status(400).send({ error: `tasks[${index}].sourceType is invalid` });
      if (sourceRef === undefined) return reply.status(400).send({ error: `tasks[${index}].sourceRef is invalid` });
      if (sourceContextJson === undefined) return reply.status(400).send({ error: `tasks[${index}].sourceContextJson is invalid` });
      if (dueDate === undefined) return reply.status(400).send({ error: `tasks[${index}].dueDate must be in YYYY-MM-DD format` });
      if (!priority || priority < 1 || priority > 3) return reply.status(400).send({ error: `tasks[${index}].priority must be 1, 2, or 3` });
      if (t.varietyId !== undefined && varietyId === null) return reply.status(400).send({ error: `tasks[${index}].varietyId must be an integer` });

      validated.push({
        ...t,
        userId,
        title,
        notes: notes ?? '',
        gardenId,
        ...(varietyId !== undefined ? { varietyId } : {}),
        sourceType,
        sourceRef: sourceRef ?? '',
        sourceContextJson: sourceContextJson ?? '{}',
        dueDate,
        priority: priority as 1 | 2 | 3,
        updatedAt: now,
      });
    }

    if (validated.length !== body.length) {
      return;
    }
    const inserted = await db.insert(tasks).values(
      validated as any
    ).returning();
    reply.status(201);
    return inserted;
  });
};

export default tasksRoutes;
