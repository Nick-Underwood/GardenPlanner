import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { guides } from '../db/schema.js';
import { eq, or, isNull } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';

const parseJsonArray = (raw: unknown): string[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
};

const parseGuide = (guide: typeof guides.$inferSelect) => ({
  ...guide,
  tags: parseJsonArray(guide.tagsJson),
  relatedPlantSlugs: parseJsonArray(guide.relatedPlantSlugsJson),
});

const toStringArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

const normalizeSlug = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const guidesRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/guides', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;

    const all = await db
      .select()
      .from(guides)
      .where(or(isNull(guides.userId), eq(guides.userId, userId)));

    let results = all.map(parseGuide);

    if (query.category) results = results.filter((guide) => guide.category === query.category);
    if (query.featured === 'true') results = results.filter((guide) => guide.isFeatured);
    if (query.q) {
      const q = query.q.toLowerCase();
      results = results.filter((guide) =>
        guide.title.toLowerCase().includes(q) ||
        guide.summary.toLowerCase().includes(q) ||
        guide.contentMarkdown.toLowerCase().includes(q) ||
        guide.tags.some((tag: string) => tag.toLowerCase().includes(q))
      );
    }

    return results.sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
  });

  fastify.get('/guides/:slug', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { slug } = request.params as { slug: string };
    const result = await db.select().from(guides).where(eq(guides.slug, slug));
    const guide = result[0];

    if (!guide || (guide.userId !== null && guide.userId !== userId)) {
      return reply.status(404).send({ error: 'Guide not found' });
    }

    return parseGuide(guide);
  });

  fastify.post('/guides', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Partial<typeof guides.$inferInsert> & {
      tags?: unknown;
      relatedPlantSlugs?: unknown;
    };

    const title = String(body.title ?? '').trim();
    if (!title) return reply.status(400).send({ error: 'Title is required' });

    const rawSlug = String(body.slug ?? '').trim();
    const slug = normalizeSlug(rawSlug || title);
    if (!slug) return reply.status(400).send({ error: 'A valid slug is required' });

    const existing = await db.select().from(guides).where(eq(guides.slug, slug));
    if (existing.length > 0) return reply.status(409).send({ error: 'Guide slug already exists' });

    const [created] = await db.insert(guides).values({
      userId,
      slug,
      title,
      summary: String(body.summary ?? ''),
      category: String(body.category ?? 'general'),
      heroEmoji: String(body.heroEmoji ?? '📘'),
      tagsJson: JSON.stringify(toStringArray(body.tags)),
      relatedPlantSlugsJson: JSON.stringify(toStringArray(body.relatedPlantSlugs)),
      contentMarkdown: String(body.contentMarkdown ?? ''),
      sourceName: String(body.sourceName ?? ''),
      sourceUrl: String(body.sourceUrl ?? ''),
      isFeatured: Boolean(body.isFeatured),
    }).returning();

    reply.status(201);
    return parseGuide(created);
  });

  fastify.patch('/guides/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const numericId = parseInt(id, 10);
    if (Number.isNaN(numericId)) return reply.status(400).send({ error: 'Invalid guide id' });

    const existing = await db.select().from(guides).where(eq(guides.id, numericId));
    const current = existing[0];
    if (!current || (current.userId !== null && current.userId !== userId)) {
      return reply.status(404).send({ error: 'Guide not found' });
    }
    if (current.userId === null) {
      return reply.status(403).send({ error: 'Cannot edit built-in guides' });
    }

    const body = request.body as Partial<typeof guides.$inferInsert> & {
      tags?: unknown;
      relatedPlantSlugs?: unknown;
    };

    let slug = current.slug;
    if (body.slug !== undefined || body.title !== undefined) {
      const baseSlug = String(body.slug ?? body.title ?? current.slug);
      slug = normalizeSlug(baseSlug);
      if (!slug) return reply.status(400).send({ error: 'A valid slug is required' });

      const sameSlug = await db.select().from(guides).where(eq(guides.slug, slug));
      const conflict = sameSlug.find((guide) => guide.id !== numericId);
      if (conflict) return reply.status(409).send({ error: 'Guide slug already exists' });
    }

    const [updated] = await db.update(guides).set({
      slug,
      title: body.title !== undefined ? String(body.title).trim() : current.title,
      summary: body.summary !== undefined ? String(body.summary) : current.summary,
      category: body.category !== undefined ? String(body.category) : current.category,
      heroEmoji: body.heroEmoji !== undefined ? String(body.heroEmoji) : current.heroEmoji,
      tagsJson: body.tags !== undefined
        ? JSON.stringify(toStringArray(body.tags))
        : (body.tagsJson !== undefined ? String(body.tagsJson) : current.tagsJson),
      relatedPlantSlugsJson: body.relatedPlantSlugs !== undefined
        ? JSON.stringify(toStringArray(body.relatedPlantSlugs))
        : (body.relatedPlantSlugsJson !== undefined ? String(body.relatedPlantSlugsJson) : current.relatedPlantSlugsJson),
      contentMarkdown: body.contentMarkdown !== undefined ? String(body.contentMarkdown) : current.contentMarkdown,
      sourceName: body.sourceName !== undefined ? String(body.sourceName) : current.sourceName,
      sourceUrl: body.sourceUrl !== undefined ? String(body.sourceUrl) : current.sourceUrl,
      isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : current.isFeatured,
      updatedAt: new Date().toISOString(),
    }).where(eq(guides.id, numericId)).returning();

    return parseGuide(updated);
  });

  fastify.delete('/guides/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const numericId = parseInt(id, 10);
    if (Number.isNaN(numericId)) return reply.status(400).send({ error: 'Invalid guide id' });

    const existing = await db.select().from(guides).where(eq(guides.id, numericId));
    const current = existing[0];
    if (!current || (current.userId !== null && current.userId !== userId)) {
      return reply.status(404).send({ error: 'Guide not found' });
    }
    if (current.userId === null) {
      return reply.status(403).send({ error: 'Cannot delete built-in guides' });
    }

    await db.delete(guides).where(eq(guides.id, numericId));
    reply.status(204).send();
  });
};

export default guidesRoutes;