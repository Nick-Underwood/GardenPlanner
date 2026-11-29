import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { zones } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { requireString, parsePagination, stripImmutableFields } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseRouteId } from '../lib/validate-route.js';
import { auditMutation } from '../lib/logger.js';

const zonesRoutes: FastifyPluginAsync = async (fastify) => {
  const ensureOwnedZone = async (zoneId: number, userId: number) => {
    const owned = await db.select({ id: zones.id }).from(zones)
      .where(and(eq(zones.id, zoneId), eq(zones.userId, userId)));
    return Boolean(owned[0]);
  };

  // ── Zones CRUD ─────────────────────────────────────────────────────────────

  fastify.get('/zones', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1–500 and offset must be ≥ 0' });
    const all = await db.select().from(zones).where(eq(zones.userId, userId));
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/zones/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const result = await db.select().from(zones)
      .where(and(eq(zones.id, parseInt(id)), eq(zones.userId, userId)));
    if (!result[0]) return notFound(reply, 'Zone not found');
    return result[0];
  });

  fastify.post('/zones', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const name = body.name ? requireString(body.name, 180) : 'My Zone';
    if (!name) return badRequest(reply, 'name must be ≤ 180 characters');

    if (!body.parcelId) return badRequest(reply, 'parcelId is required');

    const zone = await db.insert(zones).values({
      ...(body as Partial<typeof zones.$inferInsert>),
      name,
      userId,
    } as any).returning().get();

    reply.status(201);
    auditMutation(request, 'create', 'zone', zone.id, { name: zone.name });
    return zone;
  });

  fastify.patch('/zones/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedZone(id, userId))) {
      return notFound(reply, 'Zone not found');
    }

    const body = stripImmutableFields(request.body as Record<string, unknown>);
    if (Object.keys(body).length === 0) {
      return badRequest(reply, 'No valid fields to update');
    }

    const result = await db.update(zones)
      .set(body as any)
      .where(eq(zones.id, id))
      .returning();

    if (!result[0]) return notFound(reply, 'Zone not found');
    auditMutation(request, 'update', 'zone', id, body);
    return result[0];
  });

  fastify.delete('/zones/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedZone(id, userId))) {
      return notFound(reply, 'Zone not found');
    }

    await db.delete(zones).where(eq(zones.id, id));
    auditMutation(request, 'delete', 'zone', id);
    reply.status(204);
    return;
  });
};

export default zonesRoutes;
