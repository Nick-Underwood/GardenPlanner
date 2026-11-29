import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { successionSchedules, seedingEvents, plantTemplates, tasks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { stripImmutableFields } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const successionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/gardens/:gardenId/succession', async (request) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const schedules = await db.select({
      sched: successionSchedules,
      plant: { name: plantTemplates.name, emoji: plantTemplates.emoji },
    })
    .from(successionSchedules)
    .leftJoin(plantTemplates, eq(successionSchedules.plantTemplateId, plantTemplates.id))
    .where(and(eq(successionSchedules.gardenId, parseInt(gardenId)), eq(successionSchedules.userId, userId)));

    return schedules.map(s => ({
      ...s.sched,
      targetCellIds: JSON.parse(s.sched.targetCellIdsJson ?? '[]'),
      plant: s.plant,
      // Compute last start date
      lastStartDate: addDays(s.sched.firstStartDate, s.sched.intervalDays * (s.sched.numSuccessions - 1)),
    }));
  });

  fastify.post('/gardens/:gardenId/succession', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const body = request.body as Record<string, unknown> & {
      targetCellIds?: number[];
      generateTasks?: boolean;
    };
    const { targetCellIds, generateTasks, ...rest } = body;

    const result = db.transaction((tx) => {
      const sched = tx.insert(successionSchedules).values({
        ...(rest as Partial<typeof successionSchedules.$inferInsert>),
        gardenId: parseInt(gardenId),
        userId,
        targetCellIdsJson: JSON.stringify(targetCellIds ?? []),
      } as any).returning().get();

      const events = [];
      for (let i = 0; i < sched.numSuccessions; i++) {
        const startDate = addDays(sched.firstStartDate, i * sched.intervalDays);
        events.push({
          successionScheduleId: sched.id,
          userId,
          eventType: 'direct_sow' as const,
          scheduledDate: startDate,
          done: false,
          notes: `Succession #${i + 1}`,
        });
      }

      if (events.length > 0) {
        tx.insert(seedingEvents).values(events as any).run();
      }

      if (generateTasks && events.length > 0) {
        const plant = sched.plantTemplateId
          ? tx.select().from(plantTemplates).where(eq(plantTemplates.id, sched.plantTemplateId)).get()
          : null;
        const plantName = plant?.name ?? 'Plant';
        const taskSourceRef = `succession:${sched.id}`;

        const taskValues = events.map((event, index) => ({
          gardenId: parseInt(gardenId),
          userId,
          category: 'plant' as const,
          title: `Sow ${plantName} — Succession #${index + 1}`,
          dueDate: event.scheduledDate,
          done: false,
          priority: 2,
          sourceType: 'calendar' as const,
          sourceRef: taskSourceRef,
          sourceContextJson: JSON.stringify({ successionScheduleId: sched.id, eventIndex: index + 1 }),
        }));
        tx.insert(tasks).values(taskValues as any).run();
      }

      return { sched, eventsCreated: events.length };
    });

    reply.status(201);
    auditMutation(request, 'create', 'succession-schedule', result.sched.id);
    return {
      ...result.sched,
      targetCellIds: JSON.parse(result.sched.targetCellIdsJson ?? '[]'),
      lastStartDate: addDays(result.sched.firstStartDate, result.sched.intervalDays * (result.sched.numSuccessions - 1)),
      eventsCreated: result.eventsCreated,
    };
  });

  fastify.delete('/succession/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const scheduleId = parseInt(id);
    const deleted = db.transaction((tx) => {
      const schedule = tx.select().from(successionSchedules)
        .where(and(eq(successionSchedules.id, scheduleId), eq(successionSchedules.userId, userId)))
        .get();
      if (!schedule) return false;

      tx.delete(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.sourceRef, `succession:${scheduleId}`)))
        .run();
      tx.delete(seedingEvents).where(eq(seedingEvents.successionScheduleId, scheduleId)).run();
      tx.delete(successionSchedules)
        .where(and(eq(successionSchedules.id, scheduleId), eq(successionSchedules.userId, userId)))
        .run();
      return true;
    });

    if (!deleted) return reply.status(404).send({ error: 'Succession schedule not found' });
    auditMutation(request, 'delete', 'succession-schedule', scheduleId);
    reply.status(204).send();
  });

  // Seeding events
  fastify.get('/gardens/:gardenId/seeding-events', async (request) => {
    const userId = resolveRequestUserId(request);
    const { gardenId } = request.params as { gardenId: string };
    const query = request.query as Record<string, string>;

    const all = await db.select().from(seedingEvents)
      .where(eq(seedingEvents.userId, userId));

    // Filter by garden via succession schedule
    const schedIds = (await db.select({ id: successionSchedules.id }).from(successionSchedules)
      .where(and(eq(successionSchedules.gardenId, parseInt(gardenId)), eq(successionSchedules.userId, userId))))
      .map(s => s.id);

    let filtered = all.filter(e => e.successionScheduleId && schedIds.includes(e.successionScheduleId));
    if (query.done !== undefined) {
      filtered = filtered.filter(e => e.done === (query.done === 'true'));
    }

    return filtered.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  });

  fastify.patch('/seeding-events/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof seedingEvents.$inferInsert>;
    const [updated] = await db.update(seedingEvents)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(seedingEvents.id, parseInt(id)), eq(seedingEvents.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Event not found' });
    return updated;
  });
};

export default successionRoutes;
