import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import {
  animalGroups, animals, animalHealthRecords, productionLogs, breedingRecords,
} from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { stripImmutableFields } from '../lib/validate.js';

const livestockRoutes: FastifyPluginAsync = async (fastify) => {

  // ── Animal Groups (flocks/herds) ──────────────────────────────────────────

  fastify.get('/livestock/groups', async (request) => {
    const userId = resolveRequestUserId(request);
    return db.select().from(animalGroups)
      .where(eq(animalGroups.userId, userId))
      .orderBy(animalGroups.name);
  });

  fastify.get('/livestock/groups/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [group] = await db.select().from(animalGroups)
      .where(and(eq(animalGroups.id, parseInt(id)), eq(animalGroups.userId, userId)));
    if (!group) return reply.status(404).send({ error: 'Group not found' });
    return group;
  });

  fastify.post('/livestock/groups', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof animalGroups.$inferInsert>;
    const [group] = await db.insert(animalGroups).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return group;
  });

  fastify.patch('/livestock/groups/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof animalGroups.$inferInsert>;
    const [updated] = await db.update(animalGroups)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(animalGroups.id, parseInt(id)), eq(animalGroups.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Group not found' });
    return updated;
  });

  fastify.delete('/livestock/groups/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(animalGroups)
      .where(and(eq(animalGroups.id, parseInt(id)), eq(animalGroups.userId, userId)));
    reply.status(204).send();
  });

  // ── Individual Animals ────────────────────────────────────────────────────

  fastify.get('/livestock/animals', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(animals)
      .where(eq(animals.userId, userId))
      .orderBy(animals.name);
    if (query.groupId) rows = rows.filter(a => a.groupId === parseInt(query.groupId));
    if (query.status) rows = rows.filter(a => a.status === query.status);
    if (query.species) rows = rows.filter(a => a.species === query.species);
    return rows;
  });

  fastify.get('/livestock/animals/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [animal] = await db.select().from(animals)
      .where(and(eq(animals.id, parseInt(id)), eq(animals.userId, userId)));
    if (!animal) return reply.status(404).send({ error: 'Animal not found' });
    return animal;
  });

  fastify.post('/livestock/animals', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof animals.$inferInsert>;
    const [animal] = await db.insert(animals).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return animal;
  });

  fastify.patch('/livestock/animals/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof animals.$inferInsert>;
    const [updated] = await db.update(animals)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(animals.id, parseInt(id)), eq(animals.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Animal not found' });
    return updated;
  });

  fastify.delete('/livestock/animals/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(animals)
      .where(and(eq(animals.id, parseInt(id)), eq(animals.userId, userId)));
    reply.status(204).send();
  });

  // ── Health Records ────────────────────────────────────────────────────────

  fastify.get('/livestock/health', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(animalHealthRecords)
      .where(eq(animalHealthRecords.userId, userId))
      .orderBy(desc(animalHealthRecords.recordDate));
    if (query.animalId) rows = rows.filter(r => r.animalId === parseInt(query.animalId));
    if (query.groupId) rows = rows.filter(r => r.groupId === parseInt(query.groupId));
    if (query.recordType) rows = rows.filter(r => r.recordType === query.recordType);
    return rows;
  });

  fastify.post('/livestock/health', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof animalHealthRecords.$inferInsert>;
    const [record] = await db.insert(animalHealthRecords).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return record;
  });

  fastify.patch('/livestock/health/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof animalHealthRecords.$inferInsert>;
    const [updated] = await db.update(animalHealthRecords)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(animalHealthRecords.id, parseInt(id)), eq(animalHealthRecords.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Record not found' });
    return updated;
  });

  fastify.delete('/livestock/health/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(animalHealthRecords)
      .where(and(eq(animalHealthRecords.id, parseInt(id)), eq(animalHealthRecords.userId, userId)));
    reply.status(204).send();
  });

  // ── Production Logs (egg counts, etc.) ───────────────────────────────────

  fastify.get('/livestock/production', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(productionLogs)
      .where(eq(productionLogs.userId, userId))
      .orderBy(desc(productionLogs.logDate));
    if (query.groupId) rows = rows.filter(r => r.groupId === parseInt(query.groupId));
    if (query.from) rows = rows.filter(r => r.logDate >= query.from);
    if (query.to) rows = rows.filter(r => r.logDate <= query.to);
    return rows;
  });

  fastify.get('/livestock/production/stats', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(productionLogs)
      .where(eq(productionLogs.userId, userId))
      .orderBy(desc(productionLogs.logDate));
    if (query.groupId) rows = rows.filter(r => r.groupId === parseInt(query.groupId));
    if (query.from) rows = rows.filter(r => r.logDate >= query.from);
    if (query.to) rows = rows.filter(r => r.logDate <= query.to);

    // Aggregate by production type
    const byType = new Map<string, { total: number; unit: string; days: number }>();
    for (const row of rows) {
      const key = `${row.productionType}-${row.quantityUnit}`;
      const existing = byType.get(key) ?? { total: 0, unit: row.quantityUnit, days: 0 };
      existing.total += row.quantityValue;
      existing.days++;
      byType.set(key, existing);
    }

    return {
      totalEntries: rows.length,
      byType: Array.from(byType.entries()).map(([key, v]) => ({
        type: key.split('-')[0],
        ...v,
        avgPerDay: v.days > 0 ? v.total / v.days : 0,
      })),
    };
  });

  fastify.post('/livestock/production', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof productionLogs.$inferInsert>;
    const [log] = await db.insert(productionLogs).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return log;
  });

  fastify.patch('/livestock/production/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof productionLogs.$inferInsert>;
    const [updated] = await db.update(productionLogs)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(productionLogs.id, parseInt(id)), eq(productionLogs.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Log not found' });
    return updated;
  });

  fastify.delete('/livestock/production/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(productionLogs)
      .where(and(eq(productionLogs.id, parseInt(id)), eq(productionLogs.userId, userId)));
    reply.status(204).send();
  });

  // ── Breeding Records ──────────────────────────────────────────────────────

  fastify.get('/livestock/breeding', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(breedingRecords)
      .where(eq(breedingRecords.userId, userId))
      .orderBy(desc(breedingRecords.breedDate));
    if (query.groupId) rows = rows.filter(r => r.groupId === parseInt(query.groupId));
    return rows;
  });

  fastify.post('/livestock/breeding', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof breedingRecords.$inferInsert>;
    const [record] = await db.insert(breedingRecords).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return record;
  });

  fastify.patch('/livestock/breeding/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof breedingRecords.$inferInsert>;
    const [updated] = await db.update(breedingRecords)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(breedingRecords.id, parseInt(id)), eq(breedingRecords.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Record not found' });
    return updated;
  });

  fastify.delete('/livestock/breeding/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(breedingRecords)
      .where(and(eq(breedingRecords.id, parseInt(id)), eq(breedingRecords.userId, userId)));
    reply.status(204).send();
  });
};

export default livestockRoutes;
