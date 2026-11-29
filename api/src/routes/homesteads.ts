import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { homesteads, homesteadGardens, parcels, zones, designDocs, designLayers, designEntities } from '../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { requireString, parsePagination, stripImmutableFields } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseRouteId } from '../lib/validate-route.js';
import { auditMutation } from '../lib/logger.js';

const homesteadsRoutes: FastifyPluginAsync = async (fastify) => {
  const ensureOwnedHomestead = async (homesteadId: number, userId: number) => {
    const owned = await db.select({ id: homesteads.id }).from(homesteads)
      .where(and(eq(homesteads.id, homesteadId), eq(homesteads.userId, userId)));
    return Boolean(owned[0]);
  };

  // ── Homesteads CRUD ────────────────────────────────────────────────────────

  fastify.get('/homesteads', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1–500 and offset must be ≥ 0' });
    const all = await db.select().from(homesteads).where(eq(homesteads.userId, userId));
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/homesteads/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const result = await db.select().from(homesteads)
      .where(and(eq(homesteads.id, parseInt(id)), eq(homesteads.userId, userId)));
    if (!result[0]) return notFound(reply, 'Homestead not found');
    return result[0];
  });

  fastify.post('/homesteads', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const name = body.name ? requireString(body.name, 180) : 'My Homestead';
    if (!name) return badRequest(reply, 'name must be ≤ 180 characters');

    const homestead = await db.insert(homesteads).values({
      ...(body as Partial<typeof homesteads.$inferInsert>),
      name,
      userId,
    } as any).returning().get();

    reply.status(201);
    auditMutation(request, 'create', 'homestead', homestead.id, { name: homestead.name });
    return homestead;
  });

  fastify.patch('/homesteads/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedHomestead(id, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    const body = stripImmutableFields(request.body as Record<string, unknown>);
    if (Object.keys(body).length === 0) {
      return badRequest(reply, 'No valid fields to update');
    }

    const result = await db.update(homesteads)
      .set(body as any)
      .where(eq(homesteads.id, id))
      .returning();

    if (!result[0]) return notFound(reply, 'Homestead not found');
    auditMutation(request, 'update', 'homestead', id, body);
    return result[0];
  });

  fastify.delete('/homesteads/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedHomestead(id, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    await db.delete(homesteads).where(eq(homesteads.id, id));
    auditMutation(request, 'delete', 'homestead', id);
    reply.status(204);
    return;
  });

  // ── Homestead Gardens (junction) ──────────────────────────────────────────

  fastify.get('/homesteads/:id/gardens', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedHomestead(id, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    const links = await db.select().from(homesteadGardens)
      .where(eq(homesteadGardens.homesteadId, id));
    return { data: links };
  });

  fastify.post('/homesteads/:id/gardens', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedHomestead(id, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    const body = request.body as { gardenId: number };
    if (!body.gardenId) return badRequest(reply, 'gardenId is required');

    const link = await db.insert(homesteadGardens).values({
      homesteadId: id,
      gardenId: body.gardenId,
      userId,
    }).returning().get();

    reply.status(201);
    auditMutation(request, 'create', 'homestead_garden', link.id, { homesteadId: id, gardenId: body.gardenId });
    return link;
  });

  fastify.delete('/homesteads/:homesteadId/gardens/:gardenId', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const params = request.params as { homesteadId: string; gardenId: string };
    const homesteadId = parseRouteId(params.homesteadId);
    const gardenId = parseRouteId(params.gardenId);

    if (!homesteadId || !gardenId || !(await ensureOwnedHomestead(homesteadId, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    await db.delete(homesteadGardens)
      .where(and(
        eq(homesteadGardens.homesteadId, homesteadId),
        eq(homesteadGardens.gardenId, gardenId)
      ));

    auditMutation(request, 'delete', 'homestead_garden', 0, { homesteadId, gardenId });
    reply.status(204);
    return;
  });

  // ── H5: Homestead rollout — materialize a plan across gardens ──────────────
  // Clones the source garden's design (designDocs → designLayers →
  // designEntities) into every other garden linked to the homestead. Each
  // target keeps its own independent copy (deep clone), so post-rollout edits
  // on one garden don't bleed into the others. Idempotent-ish: if a target
  // already has a design doc it is skipped (caller can force via replaceExisting).
  fastify.post('/homesteads/:id/rollout', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const id = parseRouteId((request.params as { id: string }).id);
    if (!id || !(await ensureOwnedHomestead(id, userId))) {
      return notFound(reply, 'Homestead not found');
    }

    const body = request.body as { sourceGardenId?: number; scope?: string[]; replaceExisting?: boolean };
    if (!body.sourceGardenId) return badRequest(reply, 'sourceGardenId is required');
    const scope = body.scope ?? ['design'];
    const replaceExisting = Boolean(body.replaceExisting);

    // Source garden must belong to this homestead.
    const sourceLink = await db.select().from(homesteadGardens)
      .where(and(
        eq(homesteadGardens.homesteadId, id),
        eq(homesteadGardens.gardenId, body.sourceGardenId),
      ))
      .limit(1);
    if (!sourceLink[0]) return badRequest(reply, 'sourceGardenId is not linked to this homestead');

    // Resolve the source design to clone.
    const sourceDesigns = await db.select().from(designDocs)
      .where(and(eq(designDocs.gardenId, body.sourceGardenId), eq(designDocs.userId, userId)))
      .limit(1);
    if (!sourceDesigns[0]) {
      return badRequest(reply, 'Source garden has no design to roll out');
    }
    const sourceDoc = sourceDesigns[0];
    const sourceLayers = await db.select().from(designLayers)
      .where(eq(designLayers.designDocId, sourceDoc.id));
    const sourceLayerIds = sourceLayers.map((l) => l.id);
    const sourceEntities = sourceLayerIds.length
      ? await db.select().from(designEntities)
          .where(inArray(designEntities.designLayerId, sourceLayerIds))
      : [];

    // Target gardens = every other linked garden.
    const links = await db.select().from(homesteadGardens)
      .where(eq(homesteadGardens.homesteadId, id));
    const targetGardenIds = links
      .map((l) => l.gardenId)
      .filter((g) => g !== body.sourceGardenId);

    const results: Array<{ gardenId: number; designDocId: number; layers: number; entities: number; replaced: boolean }> = [];

    for (const targetGardenId of targetGardenIds) {
      // Get or create the target's design doc.
      const existing = await db.select().from(designDocs)
        .where(and(eq(designDocs.gardenId, targetGardenId), eq(designDocs.userId, userId)))
        .limit(1);

      let targetDocId: number;
      let replaced = false;

      if (existing[0]) {
        if (!replaceExisting) {
          results.push({ gardenId: targetGardenId, designDocId: existing[0].id, layers: 0, entities: 0, replaced: false });
          continue;
        }
        // Replace: drop existing layers + entities, reuse the doc row.
        const oldLayers = await db.select({ id: designLayers.id }).from(designLayers)
          .where(eq(designLayers.designDocId, existing[0].id));
        const oldLayerIds = oldLayers.map((l) => l.id);
        if (oldLayerIds.length) {
          await db.delete(designEntities).where(inArray(designEntities.designLayerId, oldLayerIds));
        }
        await db.delete(designLayers).where(eq(designLayers.designDocId, existing[0].id));
        targetDocId = existing[0].id;
        replaced = true;
      } else {
        const created = await db.insert(designDocs).values({
          gardenId: targetGardenId,
          userId,
          title: sourceDoc.title,
          description: sourceDoc.description,
          metadataJson: sourceDoc.metadataJson,
        }).returning().get();
        targetDocId = created.id;
      }

      // Deep-clone layers + entities.
      let entityCount = 0;
      for (const layer of sourceLayers) {
        const newLayer = await db.insert(designLayers).values({
          designDocId: targetDocId,
          userId,
          layerIndex: layer.layerIndex,
          name: layer.name,
          isVisible: layer.isVisible,
          isLocked: layer.isLocked,
          backgroundImageUrl: layer.backgroundImageUrl ?? '',
          backgroundOpacity: layer.backgroundOpacity,
          backgroundOffsetX: layer.backgroundOffsetX,
          backgroundOffsetY: layer.backgroundOffsetY,
          backgroundScaleX: layer.backgroundScaleX,
          backgroundScaleY: layer.backgroundScaleY,
          backgroundRotationDeg: layer.backgroundRotationDeg,
        }).returning().get();

        const layerEntities = sourceEntities.filter((e) => e.designLayerId === layer.id);
        for (const ent of layerEntities) {
          await db.insert(designEntities).values({
            designLayerId: newLayer.id,
            userId,
            entityType: ent.entityType,
            label: ent.label,
            geometryJson: ent.geometryJson,
            styleJson: ent.styleJson,
            propertiesJson: ent.propertiesJson,
          });
          entityCount++;
        }
      }

      results.push({
        gardenId: targetGardenId,
        designDocId: targetDocId,
        layers: sourceLayers.length,
        entities: entityCount,
        replaced,
      });
    }

    auditMutation(request, 'rollout', 'homestead', id, {
      sourceGardenId: body.sourceGardenId,
      scope,
      targetGardenIds,
      replacedCount: results.filter((r) => r.replaced).length,
      skippedCount: results.filter((r) => r.layers === 0 && !r.replaced).length,
    });

    reply.status(200);
    return {
      status: 'rolled-out',
      homesteadId: id,
      sourceGardenId: body.sourceGardenId,
      scope,
      targets: results,
    };
  });
};

export default homesteadsRoutes;
