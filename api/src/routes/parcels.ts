import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { parcels } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { requireString, parsePagination, stripImmutableFields } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseRouteId } from '../lib/validate-route.js';
import { auditMutation } from '../lib/logger.js';

const parcelsRoutes: FastifyPluginAsync = async (fastify) => {
  const ensureOwnedParcel = async (parcelId: number, userId: number) => {
    const owned = await db.select({ id: parcels.id }).from(parcels)
      .where(and(eq(parcels.id, parcelId), eq(parcels.userId, userId)));
    return Boolean(owned[0]);
  };

  // ── Parcels CRUD ───────────────────────────────────────────────────────────

  fastify.get('/parcels', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1–500 and offset must be ≥ 0' });
    const all = await db.select().from(parcels).where(eq(parcels.userId, userId));
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/parcels/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const result = await db.select().from(parcels)
      .where(and(eq(parcels.id, parseInt(id)), eq(parcels.userId, userId)));
    if (!result[0]) return notFound(reply, 'Parcel not found');
    return result[0];
  });

  fastify.post('/parcels', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const name = body.name ? requireString(body.name, 180) : 'My Parcel';
    if (!name) return badRequest(reply, 'name must be ≤ 180 characters');

    if (!body.homesteadId) return badRequest(reply, 'homesteadId is required');

    const parcel = await db.insert(parcels).values({
      ...(body as Partial<typeof parcels.$inferInsert>),
      name,
      userId,
    } as any).returning().get();

    reply.status(201);
    auditMutation(request, 'create', 'parcel', parcel.id, { name: parcel.name });
    return parcel;
  });

  fastify.patch('/parcels/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedParcel(id, userId))) {
      return notFound(reply, 'Parcel not found');
    }

    const body = stripImmutableFields(request.body as Record<string, unknown>);
    if (Object.keys(body).length === 0) {
      return badRequest(reply, 'No valid fields to update');
    }

    const result = await db.update(parcels)
      .set(body as any)
      .where(eq(parcels.id, id))
      .returning();

    if (!result[0]) return notFound(reply, 'Parcel not found');
    auditMutation(request, 'update', 'parcel', id, body);
    return result[0];
  });

  fastify.delete('/parcels/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedParcel(id, userId))) {
      return notFound(reply, 'Parcel not found');
    }

    await db.delete(parcels).where(eq(parcels.id, id));
    auditMutation(request, 'delete', 'parcel', id);
    reply.status(204);
    return;
  });
};

export default parcelsRoutes;
