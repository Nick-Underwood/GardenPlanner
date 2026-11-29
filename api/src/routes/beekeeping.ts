import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import {
  hives, hiveInspections, honeyHarvests, hiveTreatments, queenEvents,
} from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { stripImmutableFields } from '../lib/validate.js';

const beekeepingRoutes: FastifyPluginAsync = async (fastify) => {

  // ── Hives ─────────────────────────────────────────────────────────────────

  fastify.get('/beekeeping/hives', async (request) => {
    const userId = resolveRequestUserId(request);
    return db.select().from(hives)
      .where(eq(hives.userId, userId))
      .orderBy(hives.name);
  });

  fastify.get('/beekeeping/hives/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [hive] = await db.select().from(hives)
      .where(and(eq(hives.id, parseInt(id)), eq(hives.userId, userId)));
    if (!hive) return reply.status(404).send({ error: 'Hive not found' });
    return hive;
  });

  fastify.post('/beekeeping/hives', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof hives.$inferInsert>;
    const [hive] = await db.insert(hives).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return hive;
  });

  fastify.patch('/beekeeping/hives/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof hives.$inferInsert>;
    const [updated] = await db.update(hives)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(hives.id, parseInt(id)), eq(hives.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Hive not found' });
    return updated;
  });

  fastify.delete('/beekeeping/hives/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(hives)
      .where(and(eq(hives.id, parseInt(id)), eq(hives.userId, userId)));
    reply.status(204).send();
  });

  // ── Hive Inspections ──────────────────────────────────────────────────────

  fastify.get('/beekeeping/inspections', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(hiveInspections)
      .where(eq(hiveInspections.userId, userId))
      .orderBy(desc(hiveInspections.inspectionDate));
    if (query.hiveId) rows = rows.filter(r => r.hiveId === parseInt(query.hiveId));
    if (query.from) rows = rows.filter(r => r.inspectionDate >= query.from);
    if (query.to) rows = rows.filter(r => r.inspectionDate <= query.to);
    return rows;
  });

  fastify.post('/beekeeping/inspections', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof hiveInspections.$inferInsert>;
    const [inspection] = await db.insert(hiveInspections).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return inspection;
  });

  fastify.patch('/beekeeping/inspections/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof hiveInspections.$inferInsert>;
    const [updated] = await db.update(hiveInspections)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(hiveInspections.id, parseInt(id)), eq(hiveInspections.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Inspection not found' });
    return updated;
  });

  fastify.delete('/beekeeping/inspections/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(hiveInspections)
      .where(and(eq(hiveInspections.id, parseInt(id)), eq(hiveInspections.userId, userId)));
    reply.status(204).send();
  });

  // ── Honey Harvests ────────────────────────────────────────────────────────

  fastify.get('/beekeeping/honey', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(honeyHarvests)
      .where(eq(honeyHarvests.userId, userId))
      .orderBy(desc(honeyHarvests.harvestDate));
    if (query.hiveId) rows = rows.filter(r => r.hiveId === parseInt(query.hiveId));
    return rows;
  });

  fastify.get('/beekeeping/honey/stats', async (request) => {
    const userId = resolveRequestUserId(request);
    const rows = await db.select().from(honeyHarvests)
      .where(eq(honeyHarvests.userId, userId));
    const totalNetLb = rows.reduce((s, r) => s + r.netWeightLb, 0);
    const totalWaxLb = rows.reduce((s, r) => s + r.waxWeightLb, 0);
    const totalJars = rows.reduce((s, r) => s + r.numJars, 0);
    const totalFrames = rows.reduce((s, r) => s + r.framesExtracted, 0);
    return { totalHarvests: rows.length, totalNetLb, totalWaxLb, totalJars, totalFrames };
  });

  fastify.post('/beekeeping/honey', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof honeyHarvests.$inferInsert>;
    const [harvest] = await db.insert(honeyHarvests).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return harvest;
  });

  fastify.patch('/beekeeping/honey/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof honeyHarvests.$inferInsert>;
    const [updated] = await db.update(honeyHarvests)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(honeyHarvests.id, parseInt(id)), eq(honeyHarvests.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Harvest not found' });
    return updated;
  });

  fastify.delete('/beekeeping/honey/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(honeyHarvests)
      .where(and(eq(honeyHarvests.id, parseInt(id)), eq(honeyHarvests.userId, userId)));
    reply.status(204).send();
  });

  // ── Hive Treatments ───────────────────────────────────────────────────────

  fastify.get('/beekeeping/treatments', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(hiveTreatments)
      .where(eq(hiveTreatments.userId, userId))
      .orderBy(desc(hiveTreatments.treatmentDate));
    if (query.hiveId) rows = rows.filter(r => r.hiveId === parseInt(query.hiveId));
    return rows;
  });

  fastify.post('/beekeeping/treatments', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof hiveTreatments.$inferInsert>;
    const [treatment] = await db.insert(hiveTreatments).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return treatment;
  });

  fastify.patch('/beekeeping/treatments/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof hiveTreatments.$inferInsert>;
    const [updated] = await db.update(hiveTreatments)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(hiveTreatments.id, parseInt(id)), eq(hiveTreatments.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Treatment not found' });
    return updated;
  });

  fastify.delete('/beekeeping/treatments/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(hiveTreatments)
      .where(and(eq(hiveTreatments.id, parseInt(id)), eq(hiveTreatments.userId, userId)));
    reply.status(204).send();
  });

  // ── Queen Events ──────────────────────────────────────────────────────────

  fastify.get('/beekeeping/queens', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(queenEvents)
      .where(eq(queenEvents.userId, userId))
      .orderBy(desc(queenEvents.eventDate));
    if (query.hiveId) rows = rows.filter(r => r.hiveId === parseInt(query.hiveId));
    return rows;
  });

  fastify.post('/beekeeping/queens', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof queenEvents.$inferInsert>;
    const [event] = await db.insert(queenEvents).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return event;
  });

  fastify.patch('/beekeeping/queens/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof queenEvents.$inferInsert>;
    const [updated] = await db.update(queenEvents)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(queenEvents.id, parseInt(id)), eq(queenEvents.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Queen event not found' });
    return updated;
  });

  fastify.delete('/beekeeping/queens/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(queenEvents)
      .where(and(eq(queenEvents.id, parseInt(id)), eq(queenEvents.userId, userId)));
    reply.status(204).send();
  });
};

export default beekeepingRoutes;
