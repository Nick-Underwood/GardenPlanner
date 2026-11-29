import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { dripZoneSpecs, irrigationZones, plantTemplates } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { auditMutation } from '../lib/logger.js';
import { computeZoneSpec, suggestPlantEmitters, normalizeWater } from '../lib/dripEmitter.js';

const dripRoutes: FastifyPluginAsync = async (fastify) => {
  // ── Zone drip spec: save / retrieve (auto-computes cached results) ──
  fastify.get('/gardens/:gardenId/irrigation/:zoneId/drip-spec', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId, zoneId } = request.params as { gardenId: string; zoneId: string };
    const [spec] = await db.select().from(dripZoneSpecs)
      .where(and(
        eq(dripZoneSpecs.irrigationZoneId, parseInt(zoneId)),
        eq(dripZoneSpecs.gardenId, parseInt(gardenId)),
        eq(dripZoneSpecs.userId, userId),
      ));
    if (!spec) return reply.status(404).send({ error: 'No drip spec for this zone' });
    return spec;
  });

  fastify.post('/gardens/:gardenId/irrigation/:zoneId/drip-spec', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId, zoneId } = request.params as { gardenId: string; zoneId: string };
    const body = request.body as Record<string, unknown>;

    const areaSqFt = Number(body.areaSqFt ?? 0);
    const emitterSpacingIn = Math.max(1, Number(body.emitterSpacingIn ?? 12));
    const emitterGph = Math.max(0, Number(body.emitterGph ?? 1.0));
    const lineSpacingIn = Math.max(0, Number(body.lineSpacingIn ?? 0));
    const runMinutesPerDay = Math.max(0, Number(body.runMinutesPerDay ?? 20));
    const notes = String(body.notes ?? '');

    // Recompute cached derived values so stored rows stay consistent.
    const computed = computeZoneSpec({ areaSqFt, emitterSpacingIn, emitterGph, lineSpacingIn, runMinutesPerDay });

    const [spec] = await db.insert(dripZoneSpecs).values({
      irrigationZoneId: parseInt(zoneId),
      gardenId: parseInt(gardenId),
      userId,
      areaSqFt,
      emitterSpacingIn,
      emitterGph,
      lineSpacingIn,
      runMinutesPerDay,
      emitterCount: computed.emitterCount,
      totalGph: computed.totalGph,
      tubingFt: computed.tubingFt,
      lines: computed.lines,
      gallonsPerDay: computed.gallonsPerDay,
      notes,
    } as any).returning();

    auditMutation(request, 'create', 'drip-zone-spec', spec.id);
    reply.status(201);
    return spec;
  });

  fastify.patch('/gardens/:gardenId/irrigation/:zoneId/drip-spec', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { gardenId, zoneId } = request.params as { gardenId: string; zoneId: string };
    const body = request.body as Record<string, unknown>;

    const [existing] = await db.select().from(dripZoneSpecs)
      .where(and(
        eq(dripZoneSpecs.irrigationZoneId, parseInt(zoneId)),
        eq(dripZoneSpecs.gardenId, parseInt(gardenId)),
        eq(dripZoneSpecs.userId, userId),
      ));
    if (!existing) return reply.status(404).send({ error: 'No drip spec for this zone' });

    const areaSqFt = Number(body.areaSqFt ?? existing.areaSqFt);
    const emitterSpacingIn = Math.max(1, Number(body.emitterSpacingIn ?? existing.emitterSpacingIn));
    const emitterGph = Math.max(0, Number(body.emitterGph ?? existing.emitterGph));
    const lineSpacingIn = Math.max(0, Number(body.lineSpacingIn ?? existing.lineSpacingIn));
    const runMinutesPerDay = Math.max(0, Number(body.runMinutesPerDay ?? existing.runMinutesPerDay));
    const notes = body.notes !== undefined ? String(body.notes) : existing.notes;

    const computed = computeZoneSpec({ areaSqFt, emitterSpacingIn, emitterGph, lineSpacingIn, runMinutesPerDay });

    const [updated] = await db.update(dripZoneSpecs)
      .set({
        areaSqFt, emitterSpacingIn, emitterGph, lineSpacingIn, runMinutesPerDay, notes,
        emitterCount: computed.emitterCount,
        totalGph: computed.totalGph,
        tubingFt: computed.tubingFt,
        lines: computed.lines,
        gallonsPerDay: computed.gallonsPerDay,
        updatedAt: new Date().toISOString(),
      } as any)
      .where(eq(dripZoneSpecs.id, existing.id))
      .returning();

    auditMutation(request, 'update', 'drip-zone-spec', existing.id);
    return updated;
  });

  // ── Plant drip suggestions: 3 options per plant template ──
  fastify.get('/plant-templates/:id/drip-suggestions', async (request, reply) => {
    const { id } = request.params as { id: string };
    const [tpl] = await db.select().from(plantTemplates).where(eq(plantTemplates.id, parseInt(id)));
    if (!tpl) return reply.status(404).send({ error: 'Plant template not found' });
    const water = normalizeWater(tpl.water as string | null);
    const suggestions = suggestPlantEmitters({ water, spacingIn: tpl.spacingIn });
    return { plantTemplateId: tpl.id, name: tpl.name, water, suggestions };
  });
};

export default dripRoutes;
