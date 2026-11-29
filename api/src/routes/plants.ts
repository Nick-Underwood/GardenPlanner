import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { plantTemplates, careSchedules } from '../db/schema.js';
import { eq, or, isNull, and } from 'drizzle-orm';
import { validateUrl, normalizeDate } from '../lib/validators.js';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { parsePagination } from '../lib/validate.js';
const SOURCE_CONFIDENCE = new Set(['low', 'medium', 'high']);

const parseTemplate = (t: typeof plantTemplates.$inferSelect) => ({
  ...t,
  genusName: t.genusName ?? '',
  speciesName: t.speciesName ?? '',
  plantType: t.plantType ?? 'annual',
  scientificName: [t.genusName, t.speciesName].filter(Boolean).join(' '),
  usdaZones: JSON.parse(t.usdaZonesJson ?? '[]'),
  spread: JSON.parse(t.spreadJson ?? '{}'),
  companionPlants: JSON.parse(t.companionPlantsJson ?? '[]'),
  antagonistPlants: JSON.parse(t.antagonistPlantsJson ?? '[]'),
  tags: JSON.parse(t.tagsJson ?? '[]'),
  careInstructionsText: t.careInstructionsText ?? '',
  careSteps: JSON.parse(t.careStepsJson ?? '[]'),
  careVideoUrl: t.careVideoUrl ?? '',
  careNotesByMonth: JSON.parse(t.careNotesByMonthJson ?? '{}'),
  sourceConfidence: SOURCE_CONFIDENCE.has(t.sourceConfidence ?? '') ? t.sourceConfidence : 'medium',
});

const plantsRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all plant templates (global + user's own)
  fastify.get('/plants', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = (request.query as Record<string, string>);
    const all = await db.select().from(plantTemplates)
      .where(or(isNull(plantTemplates.userId), eq(plantTemplates.userId, userId)));

    let results = all.map(parseTemplate);

    // Filtering
    if (query.category) results = results.filter(p => p.category === query.category);
    if (query.cropFamily) results = results.filter(p => p.cropFamily === query.cropFamily);
    if (query.plantType) results = results.filter(p => p.plantType === query.plantType);
    if (query.genus) results = results.filter(p => p.genusName.toLowerCase() === query.genus!.toLowerCase());
    if (query.sun) results = results.filter(p => p.sun === query.sun);
    if (query.water) results = results.filter(p => p.water === query.water);
    if (query.isPerennial !== undefined) results = results.filter(p => p.isPerennial === (query.isPerennial === 'true'));
    if (query.zone) {
      const z = parseInt(query.zone);
      results = results.filter(p => p.usdaZones.includes(z));
    }
    if (query.q) {
      const q = query.q.toLowerCase();
      results = results.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((t: string) => t.toLowerCase().includes(q))
      );
    }

    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1-500 and offset must be >= 0' });
    const total = results.length;
    const data = results.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/plants/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await db.select().from(plantTemplates)
      .where(eq(plantTemplates.id, parseInt(id)));
    if (!result[0]) return reply.status(404).send({ error: 'Plant not found' });
    return parseTemplate(result[0]);
  });

  fastify.get('/plants/slug/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const result = await db.select().from(plantTemplates)
      .where(eq(plantTemplates.slug, slug));
    if (!result[0]) return reply.status(404).send({ error: 'Plant not found' });
    return parseTemplate(result[0]);
  });

  fastify.post('/plants', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof plantTemplates.$inferInsert> & {
      usdaZones?: number[];
      spread?: { seedling: number; midlife: number; mature: number };
      companionPlants?: string[];
      antagonistPlants?: string[];
      tags?: string[];
    };

    if (!body.name || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 180) {
      return reply.status(400).send({ error: 'name is required and must be ≤ 180 characters', code: 'BAD_REQUEST', statusCode: 400 });
    }
    if (!body.slug || typeof body.slug !== 'string' || !body.slug.trim() || body.slug.length > 100) {
      return reply.status(400).send({ error: 'slug is required and must be ≤ 100 characters', code: 'BAD_REQUEST', statusCode: 400 });
    }

    const { usdaZones, spread, companionPlants, antagonistPlants, tags, genusName, speciesName, plantType, ...rest } = body;

    if (rest.sourceConfidence && !SOURCE_CONFIDENCE.has(rest.sourceConfidence)) {
      return reply.status(400).send({ error: 'sourceConfidence must be one of: low, medium, high' });
    }
    const urlError = validateUrl(rest.sourceUrl);
    if (urlError) return reply.status(400).send({ error: urlError });
    if (rest.sourceLastVerified) rest.sourceLastVerified = normalizeDate(rest.sourceLastVerified) ?? '';

    const [plant] = await db.insert(plantTemplates).values({
      ...rest,
      userId,
      genusName: typeof genusName === 'string' ? genusName : '',
      speciesName: typeof speciesName === 'string' ? speciesName : '',
      plantType: typeof plantType === 'string' ? plantType : 'annual',
      sourceConfidence: rest.sourceConfidence ?? 'medium',
      usdaZonesJson: JSON.stringify(usdaZones ?? []),
      spreadJson: JSON.stringify(spread ?? { seedling: 4, midlife: 8, mature: 12 }),
      companionPlantsJson: JSON.stringify(companionPlants ?? []),
      antagonistPlantsJson: JSON.stringify(antagonistPlants ?? []),
      tagsJson: JSON.stringify(tags ?? []),
    } as any).returning();

    reply.status(201);
    return parseTemplate(plant);
  });

  fastify.patch('/plants/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;
    const { usdaZones, spread, companionPlants, antagonistPlants, tags, ...rest } = body;

    if (typeof rest.sourceConfidence === 'string' && !SOURCE_CONFIDENCE.has(rest.sourceConfidence)) {
      return reply.status(400).send({ error: 'sourceConfidence must be one of: low, medium, high' });
    }
    const urlError = validateUrl(rest.sourceUrl);
    if (urlError) return reply.status(400).send({ error: urlError });
    if (typeof rest.sourceLastVerified === 'string' && rest.sourceLastVerified) {
      rest.sourceLastVerified = normalizeDate(rest.sourceLastVerified) ?? rest.sourceLastVerified;
    }

    const patch: Record<string, unknown> = { ...rest, updatedAt: new Date().toISOString() };
    if (usdaZones !== undefined) patch.usdaZonesJson = JSON.stringify(usdaZones);
    if (spread !== undefined) patch.spreadJson = JSON.stringify(spread);
    if (companionPlants !== undefined) patch.companionPlantsJson = JSON.stringify(companionPlants);
    if (antagonistPlants !== undefined) patch.antagonistPlantsJson = JSON.stringify(antagonistPlants);
    if (tags !== undefined) patch.tagsJson = JSON.stringify(tags);

    const existing = await db.select().from(plantTemplates)
      .where(eq(plantTemplates.id, parseInt(id)));
    if (!existing[0]) return reply.status(404).send({ error: 'Plant not found' });
    if (existing[0].userId === null) return reply.status(403).send({ error: 'Cannot edit built-in plant templates' });
    if (existing[0].userId !== userId) return reply.status(404).send({ error: 'Plant not found' });

    const [updated] = await db.update(plantTemplates)
      .set(patch as Partial<typeof plantTemplates.$inferInsert>)
      .where(and(eq(plantTemplates.id, parseInt(id)), eq(plantTemplates.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Plant not found' });
    return parseTemplate(updated);
  });

  fastify.delete('/plants/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    // Only allow deleting user-owned templates
    const existing = await db.select().from(plantTemplates)
      .where(eq(plantTemplates.id, parseInt(id)));
    if (!existing[0]) return reply.status(404).send({ error: 'Plant not found' });
    if (existing[0].userId === null) return reply.status(403).send({ error: 'Cannot delete built-in plant templates' });
    if (existing[0].userId !== userId) return reply.status(404).send({ error: 'Plant not found' });

    await db.delete(plantTemplates)
      .where(and(eq(plantTemplates.id, parseInt(id)), eq(plantTemplates.userId, userId)));
    reply.status(204).send();
  });

  // ─── Bulk import ────────────────────────────────────────────────────────────
  // POST /plants/bulk
  // Body: { dryRun?: boolean; plants: PlantImportItem[] }
  // Returns: { created, skipped, errors } (dry-run doesn't write)
  fastify.post('/plants/bulk', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as {
      dryRun?: boolean;
      plants?: unknown[];
    };

    if (!Array.isArray(body?.plants) || body.plants.length === 0) {
      return reply.status(400).send({ error: '`plants` must be a non-empty array' });
    }
    if (body.plants.length > 500) {
      return reply.status(400).send({ error: 'Batch limit is 500 plants per request' });
    }

    const dryRun = body.dryRun === true;

    // Fetch existing slugs for duplicate detection
    const existing = await db.select({ slug: plantTemplates.slug }).from(plantTemplates);
    const existingSlugs = new Set(existing.map(r => r.slug));

    const created: string[] = [];
    const skipped: string[] = [];
    const errors: Array<{ index: number; slug?: string; error: string }> = [];

    const toInsert: Array<typeof plantTemplates.$inferInsert> = [];

    for (let i = 0; i < body.plants.length; i++) {
      const item = body.plants[i] as Record<string, unknown>;

      if (!item || typeof item !== 'object') {
        errors.push({ index: i, error: 'Item must be an object' });
        continue;
      }

      const slug = typeof item.slug === 'string' ? item.slug.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';

      if (!slug) { errors.push({ index: i, error: '`slug` is required' }); continue; }
      if (!name) { errors.push({ index: i, slug, error: '`name` is required' }); continue; }

      if (existingSlugs.has(slug)) {
        skipped.push(slug);
        continue;
      }

      if (item.sourceConfidence !== undefined && !SOURCE_CONFIDENCE.has(item.sourceConfidence as string)) {
        errors.push({ index: i, slug, error: 'sourceConfidence must be low|medium|high' });
        continue;
      }

      const urlErr = validateUrl(item.sourceUrl);
      if (urlErr) { errors.push({ index: i, slug, error: urlErr }); continue; }

      const usdaZones = Array.isArray(item.usdaZones) ? item.usdaZones as number[] : [];
      const spread = (item.spread && typeof item.spread === 'object')
        ? item.spread as { seedling: number; midlife: number; mature: number }
        : { seedling: 4, midlife: 8, mature: 12 };

      toInsert.push({
        slug,
        name,
        userId,
        emoji: typeof item.emoji === 'string' ? item.emoji : '🌱',
        category: typeof item.category === 'string' ? item.category : 'vegetable',
        cropFamily: typeof item.cropFamily === 'string' ? item.cropFamily : '',
        genusName: typeof item.genusName === 'string' ? item.genusName : '',
        speciesName: typeof item.speciesName === 'string' ? item.speciesName : '',
        plantType: typeof item.plantType === 'string' ? item.plantType : 'annual',
        sun: typeof item.sun === 'string' ? item.sun : 'full',
        water: typeof item.water === 'string' ? item.water : 'moderate',
        usdaZonesJson: JSON.stringify(usdaZones),
        spreadJson: JSON.stringify(spread),
        spacingIn: typeof item.spacingIn === 'number' ? item.spacingIn : 12,
        rowSpacingIn: typeof item.rowSpacingIn === 'number' ? item.rowSpacingIn : 18,
        daysToMaturityMin: typeof item.daysToMaturityMin === 'number' ? item.daysToMaturityMin : undefined,
        daysToMaturityMax: typeof item.daysToMaturityMax === 'number' ? item.daysToMaturityMax : undefined,
        indoorWeeksBefore: typeof item.indoorWeeksBefore === 'number' ? item.indoorWeeksBefore : undefined,
        transplantOffset: typeof item.transplantOffset === 'number' ? item.transplantOffset : 0,
        cultivar: typeof item.cultivar === 'string' ? item.cultivar : '',
        successionIntervalDays: typeof item.successionIntervalDays === 'number' ? item.successionIntervalDays : undefined,
        frostToleranceC: typeof item.frostToleranceC === 'number' ? item.frostToleranceC : undefined,
        heatToleranceC: typeof item.heatToleranceC === 'number' ? item.heatToleranceC : undefined,
        storageLifeDays: typeof item.storageLifeDays === 'number' ? item.storageLifeDays : undefined,
        diseaseNotes: typeof item.diseaseNotes === 'string' ? item.diseaseNotes : '',
        sourceName: typeof item.sourceName === 'string' ? item.sourceName : '',
        sourceUrl: typeof item.sourceUrl === 'string' ? item.sourceUrl : '',
        sourceConfidence: SOURCE_CONFIDENCE.has(item.sourceConfidence as string)
          ? (item.sourceConfidence as string) : 'medium',
        sourceLastVerified: normalizeDate(item.sourceLastVerified) ?? '',
        description: typeof item.description === 'string' ? item.description : '',
        isPerennial: item.isPerennial === true,
      } as typeof plantTemplates.$inferInsert);

      created.push(slug);
      existingSlugs.add(slug); // prevent duplicates within the same batch
    }

    if (!dryRun && toInsert.length > 0) {
      // Insert in chunks of 100 to avoid SQLite bind-parameter limits
      for (let off = 0; off < toInsert.length; off += 100) {
        await db.insert(plantTemplates).values(toInsert.slice(off, off + 100) as any);
      }
    }

    reply.status(dryRun ? 200 : 201);
    return {
      dryRun,
      created: created.length,
      skipped: skipped.length,
      errors: errors.length,
      createdSlugs: created,
      skippedSlugs: skipped,
      errorDetails: errors,
    };
  });

  // ─── Taxonomy index ────────────────────────────────────────────────────────
  // GET /plants/taxonomy
  // Returns the distinct genera / families present, for building a species
  // browser. Built-in (userId = null) and user-owned plants are included.
  fastify.get('/plants/taxonomy', async (request) => {
    const userId = resolveRequestUserId(request);
    const all = await db.select({
      id: plantTemplates.id,
      slug: plantTemplates.slug,
      name: plantTemplates.name,
      emoji: plantTemplates.emoji,
      genusName: plantTemplates.genusName,
      speciesName: plantTemplates.speciesName,
      plantType: plantTemplates.plantType,
      cropFamily: plantTemplates.cropFamily,
      category: plantTemplates.category,
    }).from(plantTemplates)
      .where(or(isNull(plantTemplates.userId), eq(plantTemplates.userId, userId)));

    const genera = new Map<string, { genus: string; speciesCount: number; plants: Array<{ id: number; slug: string; name: string; emoji: string; binomial: string; plantType: string }> }>();
    const families = new Map<string, number>();
    let withTaxonomy = 0;

    for (const p of all) {
      const binomial = [p.genusName, p.speciesName].filter(Boolean).join(' ');
      if (binomial) withTaxonomy++;
      const genus = p.genusName || 'Unspecified';
      if (!genera.has(genus)) genera.set(genus, { genus, speciesCount: 0, plants: [] });
      const g = genera.get(genus)!;
      g.speciesCount++;
      g.plants.push({
        id: p.id,
        slug: p.slug,
        name: p.name,
        emoji: p.emoji,
        binomial,
        plantType: p.plantType || 'annual',
      });
      const fam = p.cropFamily || 'uncategorized';
      families.set(fam, (families.get(fam) ?? 0) + 1);
    }

    const generaList = Array.from(genera.values())
      .sort((a, b) => a.genus.localeCompare(b.genus))
      .map(g => ({ ...g, plants: g.plants.sort((a, b) => a.name.localeCompare(b.name)) }));

    return {
      total: all.length,
      withTaxonomy,
      genera: generaList,
      families: Array.from(families.entries())
        .map(([family, count]) => ({ family, count }))
        .sort((a, b) => a.family.localeCompare(b.family)),
    };
  });

  // Get care schedules for a plant
  fastify.get('/plants/:id/care-schedules', async (request) => {
    const { id } = request.params as { id: string };
    const results = await db.select().from(careSchedules)
      .where(eq(careSchedules.plantTemplateId, parseInt(id)));
    return results.map(r => ({
      ...r,
      detailedSteps: JSON.parse(r.detailedStepsJson ?? '[]'),
    }));
  });
};

export default plantsRoutes;
