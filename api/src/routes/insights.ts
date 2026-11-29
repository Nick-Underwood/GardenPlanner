import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { gardens, harvestLog, observations } from '../db/schema.js';
import { resolveRequestUserId } from '../lib/auth-context.js';

type TrendDirection = 'up' | 'down' | 'flat';
type TrendConfidence = 'high' | 'medium' | 'low';

function asInt(input: unknown) {
  const n = Number(input);
  return Number.isInteger(n) ? n : null;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function windowStart(daysBack: number, now: Date) {
  return dateKey(new Date(startOfDay(now).getTime() - daysBack * 86400000));
}

function normalizeToLb(quantityValue: number, quantityUnit: string) {
  switch (quantityUnit) {
    case 'oz':
      return quantityValue / 16;
    case 'kg':
      return quantityValue * 2.205;
    case 'g':
      return quantityValue / 453.6;
    default:
      return quantityValue;
  }
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

function trendFromDelta(current: number, previous: number): TrendDirection {
  if (previous <= 0 && current > 0) return 'up';
  if (current <= 0 && previous > 0) return 'down';
  if (previous <= 0 && current <= 0) return 'flat';
  const ratio = (current - previous) / previous;
  if (ratio > 0.1) return 'up';
  if (ratio < -0.1) return 'down';
  return 'flat';
}

const insightsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/insights/trends', {
    schema: {
      tags: ['planning'],
      summary: 'Get trend insights derived from harvest and observation history',
      querystring: {
        type: 'object',
        required: ['gardenId'],
        properties: {
          gardenId: { type: 'integer' },
        },
      },
      response: {
        200: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              detail: { type: 'string' },
              trend: { type: 'string', enum: ['up', 'down', 'flat'] },
              confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
              actionHref: { type: 'string' },
            },
          },
        },
        400: { type: 'object', properties: { error: { type: 'string' } } },
        404: { type: 'object', properties: { error: { type: 'string' } } },
      },
    },
  }, async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as { gardenId?: number | string };
    const gardenId = asInt(query.gardenId);
    if (!gardenId) {
      reply.code(400).send({ error: 'gardenId must be an integer' });
      return;
    }

    const [garden] = await db.select().from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden) {
      reply.code(404).send({ error: 'Garden not found' });
      return;
    }

    const now = new Date();
    const todayKey = dateKey(now);
    const currentStart = windowStart(30, now);
    const previousStart = windowStart(60, now);

    const harvestRows = await db.select().from(harvestLog)
      .where(and(eq(harvestLog.userId, userId), eq(harvestLog.gardenId, gardenId)));

    let currentHarvestLb = 0;
    let previousHarvestLb = 0;

    for (const entry of harvestRows) {
      const lbs = normalizeToLb(entry.quantityValue, entry.quantityUnit);
      if (entry.harvestDate >= currentStart && entry.harvestDate <= todayKey) {
        currentHarvestLb += lbs;
      } else if (entry.harvestDate >= previousStart && entry.harvestDate < currentStart) {
        previousHarvestLb += lbs;
      }
    }

    const observationRows = await db.select().from(observations)
      .where(and(eq(observations.userId, userId), eq(observations.gardenId, gardenId)));

    let currentObservationCount = 0;
    let previousObservationCount = 0;
    const tagFrequency = new Map<string, number>();

    for (const entry of observationRows) {
      if (entry.observationDate >= currentStart && entry.observationDate <= todayKey) {
        currentObservationCount++;
        const tags = parseJsonArray(entry.tagsJson);
        for (const tag of tags) {
          const normalized = String(tag ?? '').trim().toLowerCase();
          if (!normalized) continue;
          tagFrequency.set(normalized, (tagFrequency.get(normalized) ?? 0) + 1);
        }
      } else if (entry.observationDate >= previousStart && entry.observationDate < currentStart) {
        previousObservationCount++;
      }
    }

    const harvestTrend = trendFromDelta(currentHarvestLb, previousHarvestLb);
    const observationTrend = trendFromDelta(currentObservationCount, previousObservationCount);

    const insights: Array<{
      id: string;
      title: string;
      detail: string;
      trend: TrendDirection;
      confidence: TrendConfidence;
      actionHref: string;
    }> = [];

    const harvestConfidence: TrendConfidence = (currentHarvestLb + previousHarvestLb) >= 20
      ? 'high'
      : (currentHarvestLb + previousHarvestLb) >= 5
        ? 'medium'
        : 'low';

    insights.push({
      id: 'harvest-output',
      title: harvestTrend === 'up' ? 'Harvest output is rising' : harvestTrend === 'down' ? 'Harvest output has slowed' : 'Harvest output is steady',
      detail: `Last 30d: ${currentHarvestLb.toFixed(1)} lb vs previous 30d: ${previousHarvestLb.toFixed(1)} lb.`,
      trend: harvestTrend,
      confidence: harvestConfidence,
      actionHref: '/harvest',
    });

    const observationConfidence: TrendConfidence = (currentObservationCount + previousObservationCount) >= 12
      ? 'high'
      : (currentObservationCount + previousObservationCount) >= 4
        ? 'medium'
        : 'low';

    insights.push({
      id: 'field-notes-cadence',
      title: observationTrend === 'up' ? 'Field-note coverage is improving' : observationTrend === 'down' ? 'Field-note cadence is dropping' : 'Field-note cadence is stable',
      detail: `Last 30d: ${currentObservationCount} notes vs previous 30d: ${previousObservationCount} notes.`,
      trend: observationTrend,
      confidence: observationConfidence,
      actionHref: '/observations',
    });

    const topTag = Array.from(tagFrequency.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topTag) {
      const [tag, count] = topTag;
      insights.push({
        id: 'dominant-observation-tag',
        title: `Most frequent recent signal: #${tag}`,
        detail: `Tag #${tag} appeared in ${count} recent observation${count === 1 ? '' : 's'}.`,
        trend: 'flat',
        confidence: count >= 4 ? 'high' : count >= 2 ? 'medium' : 'low',
        actionHref: `/observations?tag=${encodeURIComponent(tag)}`,
      });
    }

    if (harvestRows.length === 0 && observationRows.length === 0) {
      return [{
        id: 'insufficient-history',
        title: 'Collect baseline operating data',
        detail: 'Add harvest entries and observations to unlock trend guidance.',
        trend: 'flat' as TrendDirection,
        confidence: 'low' as TrendConfidence,
        actionHref: '/observations',
      }];
    }

    return insights.slice(0, 3);
  });
};

export default insightsRoutes;