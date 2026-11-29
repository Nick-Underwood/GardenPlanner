import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { preservationBatches, preservationInventory } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { stripImmutableFields } from '../lib/validate.js';

const preservationRoutes: FastifyPluginAsync = async (fastify) => {

  // ── Preservation Batches ──────────────────────────────────────────────────

  fastify.get('/preservation/batches', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(preservationBatches)
      .where(eq(preservationBatches.userId, userId))
      .orderBy(desc(preservationBatches.batchDate));
    if (query.method) rows = rows.filter(r => r.method === query.method);
    if (query.gardenId) rows = rows.filter(r => r.gardenId === parseInt(query.gardenId));
    if (query.from) rows = rows.filter(r => r.batchDate >= query.from);
    if (query.to) rows = rows.filter(r => r.batchDate <= query.to);
    return rows;
  });

  fastify.get('/preservation/batches/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [batch] = await db.select().from(preservationBatches)
      .where(and(eq(preservationBatches.id, parseInt(id)), eq(preservationBatches.userId, userId)));
    if (!batch) return reply.status(404).send({ error: 'Batch not found' });
    return batch;
  });

  fastify.post('/preservation/batches', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof preservationBatches.$inferInsert>;
    const batch = db.transaction((tx) => {
      const batch = tx.insert(preservationBatches).values({
        ...body,
        userId,
      } as any).returning().get();

      if (batch.numContainers > 0) {
        tx.insert(preservationInventory).values({
          userId,
          batchId: batch.id,
          itemName: batch.produceName + (batch.recipeName ? ` — ${batch.recipeName}` : ''),
          quantityRemaining: batch.numContainers - (batch.sealFailures ?? 0),
          containerSize: batch.containerSize,
          bestByDate: batch.bestByDate ?? undefined,
          storageLocation: batch.storageLocation,
          condition: 'sealed',
          notes: '',
        }).run();
      }

      return batch;
    });

    reply.status(201);
    return batch;
  });

  fastify.patch('/preservation/batches/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof preservationBatches.$inferInsert>;
    const [updated] = await db.update(preservationBatches)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(preservationBatches.id, parseInt(id)), eq(preservationBatches.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Batch not found' });
    return updated;
  });

  fastify.delete('/preservation/batches/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const batchId = parseInt(id);
    const deleted = db.transaction((tx) => {
      const batch = tx.select().from(preservationBatches)
        .where(and(eq(preservationBatches.id, batchId), eq(preservationBatches.userId, userId)))
        .get();
      if (!batch) return false;

      tx.delete(preservationInventory)
        .where(and(eq(preservationInventory.batchId, batchId), eq(preservationInventory.userId, userId)))
        .run();
      tx.delete(preservationBatches)
        .where(and(eq(preservationBatches.id, batchId), eq(preservationBatches.userId, userId)))
        .run();
      return true;
    });

    if (!deleted) return reply.status(404).send({ error: 'Batch not found' });
    reply.status(204).send();
  });

  // Stats endpoint
  fastify.get('/preservation/batches/stats', async (request) => {
    const userId = resolveRequestUserId(request);
    const rows = await db.select().from(preservationBatches)
      .where(eq(preservationBatches.userId, userId));

    const byMethod = new Map<string, { count: number; containers: number }>();
    for (const row of rows) {
      const existing = byMethod.get(row.method) ?? { count: 0, containers: 0 };
      existing.count++;
      existing.containers += row.numContainers;
      byMethod.set(row.method, existing);
    }

    const totalContainers = rows.reduce((s, r) => s + r.numContainers, 0);
    const totalProduceLbs = rows.reduce((s, r) => s + (r.totalProduceLbs ?? 0), 0);

    return {
      totalBatches: rows.length,
      totalContainers,
      totalProduceLbs,
      byMethod: Array.from(byMethod.entries()).map(([method, v]) => ({ method, ...v })),
    };
  });

  // ── Preservation Inventory ────────────────────────────────────────────────

  fastify.get('/preservation/inventory', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    let rows = await db.select().from(preservationInventory)
      .where(eq(preservationInventory.userId, userId))
      .orderBy(preservationInventory.itemName);
    if (query.storageLocation) rows = rows.filter(r => r.storageLocation === query.storageLocation);
    if (query.condition) rows = rows.filter(r => r.condition === query.condition);
    // Exclude used-up by default unless explicitly requested
    if (!query.includeEmpty) rows = rows.filter(r => r.quantityRemaining > 0);
    return rows;
  });

  fastify.post('/preservation/inventory', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof preservationInventory.$inferInsert>;
    const [item] = await db.insert(preservationInventory).values({
      ...body,
      userId,
    } as any).returning();
    reply.status(201);
    return item;
  });

  fastify.patch('/preservation/inventory/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof preservationInventory.$inferInsert>;
    const [updated] = await db.update(preservationInventory)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(preservationInventory.id, parseInt(id)), eq(preservationInventory.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Inventory item not found' });
    return updated;
  });

  fastify.delete('/preservation/inventory/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(preservationInventory)
      .where(and(eq(preservationInventory.id, parseInt(id)), eq(preservationInventory.userId, userId)));
    reply.status(204).send();
  });
};

export default preservationRoutes;
