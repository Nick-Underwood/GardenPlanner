import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { seedVendors, seedListings, plantTemplates } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt, parsePagination, stripImmutableFields } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

const seedRoutes: FastifyPluginAsync = async (fastify) => {
  // ── Seed Vendors ─────────────────────────────────────────────────────────

  fastify.get('/seed-vendors', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1-500 and offset must be >= 0' });

    const all = await db.select().from(seedVendors)
      .where(eq(seedVendors.userId, userId));
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/seed-vendors/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const [vendor] = await db.select().from(seedVendors)
      .where(and(eq(seedVendors.id, parseInt(id)), eq(seedVendors.userId, userId)));
    if (!vendor) return reply.status(404).send({ error: 'Vendor not found' });
    return vendor;
  });

  fastify.post('/seed-vendors', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof seedVendors.$inferInsert>;
    const [vendor] = await db.insert(seedVendors).values({
      ...body,
      userId,
    } as any).returning();
    auditMutation(request, 'create', 'seed-vendor', vendor.id);
    reply.status(201);
    return vendor;
  });

  fastify.patch('/seed-vendors/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof seedVendors.$inferInsert>;
    const [updated] = await db.update(seedVendors)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(seedVendors.id, parseInt(id)), eq(seedVendors.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Vendor not found' });
    auditMutation(request, 'update', 'seed-vendor', parseInt(id));
    return updated;
  });

  fastify.delete('/seed-vendors/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(seedVendors).where(and(eq(seedVendors.id, parseInt(id)), eq(seedVendors.userId, userId)));
    auditMutation(request, 'delete', 'seed-vendor', parseInt(id));
    reply.status(204).send();
  });

  // ── Seed Listings ────────────────────────────────────────────────────────

  fastify.get('/seed-listings', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;

    const results = await db.select({
      listing: seedListings,
      plant: {
        id: plantTemplates.id,
        name: plantTemplates.name,
        emoji: plantTemplates.emoji,
        slug: plantTemplates.slug,
        category: plantTemplates.category,
      },
      vendor: {
        id: seedVendors.id,
        name: seedVendors.name,
        website: seedVendors.website,
        logoEmoji: seedVendors.logoEmoji,
      },
    })
    .from(seedListings)
    .leftJoin(plantTemplates, eq(seedListings.plantTemplateId, plantTemplates.id))
    .leftJoin(seedVendors, eq(seedListings.seedVendorId, seedVendors.id))
    .where(eq(seedListings.userId, userId));

    let filtered = results.map(r => ({ ...r.listing, plant: r.plant, vendor: r.vendor }));

    if (query.plantTemplateId) filtered = filtered.filter(l => l.plantTemplateId === parseInt(query.plantTemplateId));
    if (query.seedVendorId) filtered = filtered.filter(l => l.seedVendorId === parseInt(query.seedVendorId));
    if (query.varietyId) filtered = filtered.filter(l => l.varietyId === parseInt(query.varietyId));
    if (query.isOrganic === 'true') filtered = filtered.filter(l => l.isOrganic);
    if (query.isHeirloom === 'true') filtered = filtered.filter(l => l.isHeirloom);

    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1-500 and offset must be >= 0' });
    const total = filtered.length;
    const data = filtered.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.post('/seed-listings', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof seedListings.$inferInsert>;

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) {
      return reply.status(400).send({ error: 'varietyId must be an integer' });
    }

    const [listing] = await db.insert(seedListings).values({
      ...body,
      ...(varietyId !== undefined ? { varietyId } : {}),
      userId,
    } as any).returning();
    auditMutation(request, 'create', 'seed-listing', listing.id);
    reply.status(201);
    return listing;
  });

  fastify.patch('/seed-listings/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Partial<typeof seedListings.$inferInsert>;

    const varietyId = body.varietyId !== undefined ? asInt(body.varietyId) : undefined;
    if (body.varietyId !== undefined && varietyId === null) {
      return reply.status(400).send({ error: 'varietyId must be an integer' });
    }

    const [updated] = await db.update(seedListings)
      .set({
        ...body,
        ...(varietyId !== undefined ? { varietyId } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(seedListings.id, parseInt(id)), eq(seedListings.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Listing not found' });
    auditMutation(request, 'update', 'seed-listing', parseInt(id));
    return updated;
  });

  fastify.delete('/seed-listings/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    await db.delete(seedListings).where(and(eq(seedListings.id, parseInt(id)), eq(seedListings.userId, userId)));
    auditMutation(request, 'delete', 'seed-listing', parseInt(id));
    reply.status(204).send();
  });

  // ── Listings for a specific plant ────────────────────────────────────────

  fastify.get('/plants/:id/seed-listings', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const query = request.query as Record<string, string>;
    const results = await db.select({
      listing: seedListings,
      vendor: {
        id: seedVendors.id,
        name: seedVendors.name,
        website: seedVendors.website,
        logoEmoji: seedVendors.logoEmoji,
      },
    })
    .from(seedListings)
    .leftJoin(seedVendors, eq(seedListings.seedVendorId, seedVendors.id))
    .where(and(
      eq(seedListings.plantTemplateId, parseInt(id)),
      eq(seedListings.userId, userId),
    ));

    const all = results.map(r => ({ ...r.listing, vendor: r.vendor }));
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1-500 and offset must be >= 0' });
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });
};

export default seedRoutes;
