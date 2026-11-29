import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { harvestLog, observations, plantings, seedListings, tasks, varieties } from '../db/schema.js';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { asInt, parsePagination, requireString } from '../lib/validate.js';
import { auditMutation } from '../lib/logger.js';

const SOURCE_CONFIDENCE = new Set(['low', 'medium', 'high']);

function normalizeStringList(input: unknown): string[] {
  if (Array.isArray(input)) return input.filter((value): value is string => typeof value === 'string').map((v) => v.trim()).filter(Boolean);
  if (typeof input === 'string') return input.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function parseSynonyms(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

const varietiesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/varieties', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1-500 and offset must be >= 0' });

    const plantTemplateId = query.plantTemplateId ? asInt(query.plantTemplateId) : null;
    if (query.plantTemplateId && plantTemplateId === null) {
      return reply.status(400).send({ error: 'plantTemplateId must be an integer' });
    }

    const all = await db.select().from(varieties).where(eq(varieties.userId, userId));
    let filtered = all;

    if (plantTemplateId) filtered = filtered.filter(v => v.plantTemplateId === plantTemplateId);
    if (query.q) {
      const q = query.q.toLowerCase();
      filtered = filtered.filter(v =>
        v.name.toLowerCase().includes(q)
        || v.slug.toLowerCase().includes(q)
        || parseSynonyms(v.synonymsJson).some(s => s.toLowerCase().includes(q))
      );
    }

    const total = filtered.length;
    const data = filtered.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/varieties/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const varietyId = asInt(id);
    if (varietyId === null) return reply.status(400).send({ error: 'id must be an integer' });

    const [item] = await db.select().from(varieties)
      .where(and(eq(varieties.id, varietyId), eq(varieties.userId, userId)));
    if (!item) return reply.status(404).send({ error: 'Variety not found' });
    return item;
  });

  fastify.get('/varieties/:id/context', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const varietyId = asInt(id);
    if (varietyId === null) return reply.status(400).send({ error: 'id must be an integer' });

    const [variety] = await db.select().from(varieties)
      .where(and(eq(varieties.id, varietyId), eq(varieties.userId, userId)));
    if (!variety) return reply.status(404).send({ error: 'Variety not found' });

    const [seedListingRows, plantingRows, taskRows, harvestRows, observationRows] = await Promise.all([
      db.select().from(seedListings).where(and(eq(seedListings.userId, userId), eq(seedListings.varietyId, varietyId))),
      db.select().from(plantings).where(and(eq(plantings.userId, userId), eq(plantings.varietyId, varietyId))),
      db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.varietyId, varietyId))),
      db.select().from(harvestLog).where(and(eq(harvestLog.userId, userId), eq(harvestLog.varietyId, varietyId))),
      db.select().from(observations).where(and(eq(observations.userId, userId), eq(observations.varietyId, varietyId))),
    ]);

    return {
      variety,
      seedListings: seedListingRows,
      plantings: plantingRows,
      tasks: taskRows,
      harvestEntries: harvestRows,
      observations: observationRows,
    };
  });

  fastify.post('/varieties', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const name = requireString(body.name, 180);
    const slug = requireString(body.slug, 180);
    if (!name) return reply.status(400).send({ error: 'name is required and must be <= 180 characters' });
    if (!slug) return reply.status(400).send({ error: 'slug is required and must be <= 180 characters' });

    const plantTemplateId = body.plantTemplateId !== undefined ? asInt(body.plantTemplateId) : null;
    if (body.plantTemplateId !== undefined && plantTemplateId === null) {
      return reply.status(400).send({ error: 'plantTemplateId must be an integer' });
    }

    if (body.sourceConfidence && (typeof body.sourceConfidence !== 'string' || !SOURCE_CONFIDENCE.has(body.sourceConfidence))) {
      return reply.status(400).send({ error: 'sourceConfidence must be one of: low, medium, high' });
    }

    const [created] = await db.insert(varieties).values({
      userId,
      plantTemplateId: plantTemplateId ?? undefined,
      name,
      slug,
      synonymsJson: JSON.stringify(Array.isArray(body.synonyms) ? body.synonyms : []),
      daysToMaturityMin: asInt(body.daysToMaturityMin) ?? undefined,
      daysToMaturityMax: asInt(body.daysToMaturityMax) ?? undefined,
      diseaseResistanceJson: JSON.stringify(Array.isArray(body.diseaseResistance) ? body.diseaseResistance : []),
      flavorTagsJson: JSON.stringify(Array.isArray(body.flavorTags) ? body.flavorTags : []),
      storageLifeDays: asInt(body.storageLifeDays) ?? undefined,
      germinationMinDays: asInt(body.germinationMinDays) ?? undefined,
      germinationMaxDays: asInt(body.germinationMaxDays) ?? undefined,
      seedDepthIn: typeof body.seedDepthIn === 'number' ? body.seedDepthIn : undefined,
      rowSpacingIn: asInt(body.rowSpacingIn) ?? undefined,
      plantSpacingIn: asInt(body.plantSpacingIn) ?? undefined,
      heatToleranceC: typeof body.heatToleranceC === 'number' ? body.heatToleranceC : undefined,
      frostToleranceC: typeof body.frostToleranceC === 'number' ? body.frostToleranceC : undefined,
      sourceName: requireString(body.sourceName, 180) ?? '',
      sourceUrl: requireString(body.sourceUrl, 500) ?? '',
      sourceConfidence: (typeof body.sourceConfidence === 'string' ? body.sourceConfidence : undefined) ?? 'medium',
      notes: requireString(body.notes, 2000) ?? '',
    }).returning();

    auditMutation(request, 'create', 'variety', created.id);
    reply.status(201);
    return created;
  });

  fastify.post('/varieties/import', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;
    const rows = Array.isArray(body.rows) ? body.rows : null;
    const mergeExisting = body.mergeExisting !== false;

    if (!rows) return reply.status(400).send({ error: 'rows must be an array' });

    const existingRows = await db.select().from(varieties).where(eq(varieties.userId, userId));
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: Array<{ index: number; error: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as Record<string, unknown>;
      const name = requireString(row.name, 180);
      if (!name) {
        errors.push({ index: i, error: 'name is required' });
        continue;
      }

      const rawSlug = requireString(row.slug, 180) ?? name;
      const slug = slugify(rawSlug);
      if (!slug) {
        errors.push({ index: i, error: 'slug normalization produced empty value' });
        continue;
      }

      const plantTemplateId = row.plantTemplateId !== undefined && row.plantTemplateId !== null
        ? asInt(row.plantTemplateId)
        : null;

      if (row.plantTemplateId !== undefined && row.plantTemplateId !== null && plantTemplateId === null) {
        errors.push({ index: i, error: 'plantTemplateId must be an integer when provided' });
        continue;
      }

      const sourceConfidence = typeof row.sourceConfidence === 'string' ? row.sourceConfidence : 'medium';
      if (!SOURCE_CONFIDENCE.has(sourceConfidence)) {
        errors.push({ index: i, error: 'sourceConfidence must be one of: low, medium, high' });
        continue;
      }

      const matched = existingRows.find((candidate) =>
        candidate.slug === slug
        || (
          candidate.name.toLowerCase() === name.toLowerCase()
          && (candidate.plantTemplateId ?? null) === (plantTemplateId ?? null)
        ),
      );

      const patch = {
        name,
        slug,
        plantTemplateId: plantTemplateId ?? undefined,
        synonymsJson: JSON.stringify(normalizeStringList(row.synonyms)),
        daysToMaturityMin: asInt(row.daysToMaturityMin) ?? undefined,
        daysToMaturityMax: asInt(row.daysToMaturityMax) ?? undefined,
        diseaseResistanceJson: JSON.stringify(normalizeStringList(row.diseaseResistance)),
        flavorTagsJson: JSON.stringify(normalizeStringList(row.flavorTags)),
        storageLifeDays: asInt(row.storageLifeDays) ?? undefined,
        germinationMinDays: asInt(row.germinationMinDays) ?? undefined,
        germinationMaxDays: asInt(row.germinationMaxDays) ?? undefined,
        seedDepthIn: typeof row.seedDepthIn === 'number' ? row.seedDepthIn : undefined,
        rowSpacingIn: asInt(row.rowSpacingIn) ?? undefined,
        plantSpacingIn: asInt(row.plantSpacingIn) ?? undefined,
        heatToleranceC: typeof row.heatToleranceC === 'number' ? row.heatToleranceC : undefined,
        frostToleranceC: typeof row.frostToleranceC === 'number' ? row.frostToleranceC : undefined,
        sourceName: requireString(row.sourceName, 180) ?? '',
        sourceUrl: requireString(row.sourceUrl, 500) ?? '',
        sourceConfidence,
        notes: requireString(row.notes, 2000) ?? '',
        updatedAt: new Date().toISOString(),
      };

      if (matched) {
        if (!mergeExisting) {
          skipped++;
          continue;
        }

        const [updatedRow] = await db.update(varieties)
          .set(patch)
          .where(and(eq(varieties.id, matched.id), eq(varieties.userId, userId)))
          .returning();
        if (updatedRow) {
          updated++;
          const index = existingRows.findIndex((candidate) => candidate.id === matched.id);
          if (index >= 0) existingRows[index] = updatedRow;
        }
        continue;
      }

      const [createdRow] = await db.insert(varieties).values({
        userId,
        ...patch,
      }).returning();
      if (createdRow) {
        created++;
        existingRows.push(createdRow);
      }
    }

    return {
      created,
      updated,
      skipped,
      errors,
      processed: rows.length,
    };
  });

  fastify.patch('/varieties/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const varietyId = asInt(id);
    if (varietyId === null) return reply.status(400).send({ error: 'id must be an integer' });

    const body = request.body as Record<string, unknown>;
    if (body.sourceConfidence && (typeof body.sourceConfidence !== 'string' || !SOURCE_CONFIDENCE.has(body.sourceConfidence))) {
      return reply.status(400).send({ error: 'sourceConfidence must be one of: low, medium, high' });
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (body.name !== undefined) patch.name = requireString(body.name, 180);
    if (body.slug !== undefined) patch.slug = requireString(body.slug, 180);
    if (body.plantTemplateId !== undefined) patch.plantTemplateId = asInt(body.plantTemplateId);
    if (body.synonyms !== undefined) patch.synonymsJson = JSON.stringify(Array.isArray(body.synonyms) ? body.synonyms : []);
    if (body.daysToMaturityMin !== undefined) patch.daysToMaturityMin = asInt(body.daysToMaturityMin);
    if (body.daysToMaturityMax !== undefined) patch.daysToMaturityMax = asInt(body.daysToMaturityMax);
    if (body.diseaseResistance !== undefined) patch.diseaseResistanceJson = JSON.stringify(Array.isArray(body.diseaseResistance) ? body.diseaseResistance : []);
    if (body.flavorTags !== undefined) patch.flavorTagsJson = JSON.stringify(Array.isArray(body.flavorTags) ? body.flavorTags : []);
    if (body.storageLifeDays !== undefined) patch.storageLifeDays = asInt(body.storageLifeDays);
    if (body.germinationMinDays !== undefined) patch.germinationMinDays = asInt(body.germinationMinDays);
    if (body.germinationMaxDays !== undefined) patch.germinationMaxDays = asInt(body.germinationMaxDays);
    if (body.seedDepthIn !== undefined) patch.seedDepthIn = typeof body.seedDepthIn === 'number' ? body.seedDepthIn : null;
    if (body.rowSpacingIn !== undefined) patch.rowSpacingIn = asInt(body.rowSpacingIn);
    if (body.plantSpacingIn !== undefined) patch.plantSpacingIn = asInt(body.plantSpacingIn);
    if (body.heatToleranceC !== undefined) patch.heatToleranceC = typeof body.heatToleranceC === 'number' ? body.heatToleranceC : null;
    if (body.frostToleranceC !== undefined) patch.frostToleranceC = typeof body.frostToleranceC === 'number' ? body.frostToleranceC : null;
    if (body.sourceName !== undefined) patch.sourceName = requireString(body.sourceName, 180) ?? '';
    if (body.sourceUrl !== undefined) patch.sourceUrl = requireString(body.sourceUrl, 500) ?? '';
    if (body.sourceConfidence !== undefined) patch.sourceConfidence = body.sourceConfidence;
    if (body.notes !== undefined) patch.notes = requireString(body.notes, 2000) ?? '';

    const [updated] = await db.update(varieties)
      .set(patch)
      .where(and(eq(varieties.id, varietyId), eq(varieties.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Variety not found' });

    auditMutation(request, 'update', 'variety', updated.id);
    return updated;
  });

  fastify.delete('/varieties/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const varietyId = asInt(id);
    if (varietyId === null) return reply.status(400).send({ error: 'id must be an integer' });

    await db.delete(varieties).where(and(eq(varieties.id, varietyId), eq(varieties.userId, userId)));
    auditMutation(request, 'delete', 'variety', varietyId);
    reply.status(204).send();
  });
};

export default varietiesRoutes;
