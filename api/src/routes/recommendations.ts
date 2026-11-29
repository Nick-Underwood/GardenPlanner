import type { FastifyPluginAsync } from 'fastify';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.js';
import { tasks, careSchedules, gardens, equipment, designDocs, designLayers, designEntities } from '../db/schema.js';
import { resolveRequestUserId } from '../lib/auth-context.js';

function asInt(input: unknown) {
  const n = Number(input);
  return Number.isInteger(n) ? n : null;
}

function parseCapabilities(input: string | null | undefined): string[] {
  if (!input) return [];
  try {
    const parsed = JSON.parse(input);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0);
  } catch {
    return [];
  }
}

function normalizePoints(points: unknown): Array<{ x: number; y: number }> {
  if (!Array.isArray(points)) return [];
  const normalized: Array<{ x: number; y: number }> = [];
  for (const point of points) {
    if (Array.isArray(point) && point.length >= 2) {
      const x = Number(point[0]);
      const y = Number(point[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) normalized.push({ x, y });
      continue;
    }

    if (point && typeof point === 'object') {
      const value = point as { x?: unknown; y?: unknown };
      const x = Number(value.x);
      const y = Number(value.y);
      if (Number.isFinite(x) && Number.isFinite(y)) normalized.push({ x, y });
    }
  }
  return normalized;
}

function hasOutOfBoundsGeometry(
  entityType: string,
  geometry: Record<string, unknown>,
  maxX: number,
  maxY: number,
): boolean {
  if (entityType === 'circle') {
    const x = Number(geometry.x);
    const y = Number(geometry.y);
    const r = Number(geometry.radius);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) return true;
    return (x - r) < 0 || (y - r) < 0 || (x + r) > maxX || (y + r) > maxY;
  }

  const points = normalizePoints(geometry.points);
  if (!points.length) return true;
  return points.some((point) => point.x < 0 || point.y < 0 || point.x > maxX || point.y > maxY);
}

const recommendationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/recommendations/today', {
    schema: {
      tags: ['planning'],
      summary: 'Get rule-based daily recommendations with explanation metadata',
      querystring: {
        type: 'object',
        required: ['gardenId'],
        properties: {
          gardenId: { type: 'integer' },
          parcelId: { type: 'integer' },
          zoneId: { type: 'integer' },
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
              reason: { type: 'string' },
              confidence: { type: 'string' },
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
    const query = request.query as { gardenId?: number | string; parcelId?: number | string; zoneId?: number | string };
    const gardenId = asInt(query.gardenId);
    if (!gardenId) { reply.code(400).send({ error: 'gardenId must be an integer' }); return; }

    const [garden] = await db.select().from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden) { reply.code(404).send({ error: 'Garden not found' }); return; }

    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    const month = today.getMonth() + 1;

    // H4: optional parcel/zone scoping — restrict task-derived signals to a
    // spatial area rather than the whole garden.
    const parcelId = asInt(query.parcelId);
    const zoneId = asInt(query.zoneId);
    if (query.parcelId && parcelId === null) { reply.code(400).send({ error: 'parcelId must be an integer' }); return; }
    if (query.zoneId && zoneId === null) { reply.code(400).send({ error: 'zoneId must be an integer' }); return; }

    const scopeConditions = [
      eq(tasks.userId, userId),
      eq(tasks.gardenId, gardenId),
      eq(tasks.done, false),
    ];
    if (parcelId !== null) scopeConditions.push(eq(tasks.parcelId, parcelId));
    if (zoneId !== null) scopeConditions.push(eq(tasks.zoneId, zoneId));

    const openTasks = await db.select().from(tasks)
      .where(and(...scopeConditions));

    const monthCare = await db.select().from(careSchedules)
      .where(and(eq(careSchedules.month, month), or(eq(careSchedules.userId, userId), isNull(careSchedules.userId))));
    const equipmentRows = await db.select().from(equipment).where(eq(equipment.userId, userId));
    const designDocRows = await db.select().from(designDocs)
      .where(and(eq(designDocs.gardenId, gardenId), eq(designDocs.userId, userId))).limit(1);

    const overdue = openTasks.filter((task) => !!task.dueDate && task.dueDate < todayKey);
    const highPriority = openTasks.filter((task) => task.priority === 1);
    const frostWindowSoon = !!garden.lastFrostDate && garden.lastFrostDate >= todayKey;
    const capabilitySet = new Set<string>();
    let widestDeckInches = 0;

    for (const row of equipmentRows) {
      for (const cap of parseCapabilities(row.capabilitiesJson)) {
        capabilitySet.add(cap);
      }
      if (typeof row.cutWidthInches === 'number' && row.cutWidthInches > widestDeckInches) {
        widestDeckInches = row.cutWidthInches;
      }
    }

    const recommendations: Array<{ id: string; title: string; reason: string; confidence: 'high' | 'medium' | 'low'; actionHref: string }> = [];

    if (overdue.length > 0) {
      recommendations.push({
        id: 'overdue-recovery',
        title: `Clear ${overdue.length} overdue task${overdue.length === 1 ? '' : 's'}`,
        reason: 'Overdue tasks increase seasonal execution risk when left unresolved.',
        confidence: 'high',
        actionHref: '/tasks?filter=overdue',
      });
    }

    if (highPriority.length > 0) {
      recommendations.push({
        id: 'high-priority',
        title: `Handle ${highPriority.length} high-priority task${highPriority.length === 1 ? '' : 's'}`,
        reason: 'High-priority tasks are likely tied to narrow timing windows.',
        confidence: 'high',
        actionHref: '/tasks',
      });
    }

    if (frostWindowSoon) {
      recommendations.push({
        id: 'frost-window',
        title: 'Frost window is near',
        reason: 'Plan sensitive planting and protection work around expected frost boundaries.',
        confidence: 'medium',
        actionHref: '/calendar',
      });
    }

    if (monthCare.length > 0) {
      recommendations.push({
        id: 'monthly-care',
        title: `Complete ${monthCare.length} monthly care prompt${monthCare.length === 1 ? '' : 's'}`,
        reason: 'Recurring care reduces disease pressure and improves reliability.',
        confidence: 'medium',
        actionHref: '/care',
      });
    }

    if (capabilitySet.has('canMow')) {
      recommendations.push({
        id: 'lawn-mow-window',
        title: widestDeckInches > 0 ? `Plan next mow with ${widestDeckInches}" deck profile` : 'Plan next mow pass sequence',
        reason: 'Equipment-aware mowing plans reduce missed strips and improve schedule estimates.',
        confidence: 'medium',
        actionHref: '/lawn',
      });
    }

    if (capabilitySet.has('canDethatch') && [3, 4, 9, 10].includes(month)) {
      recommendations.push({
        id: 'lawn-dethatch-seasonal',
        title: 'Seasonal dethatch window is open',
        reason: 'Spring and fall dethatching helps reduce thatch buildup without peak heat stress.',
        confidence: 'medium',
        actionHref: '/lawn',
      });
    }

    if (capabilitySet.has('canSweep')) {
      recommendations.push({
        id: 'lawn-sweep-cleanup',
        title: 'Schedule tow-behind sweep cleanup',
        reason: 'Sweeper support can replace manual raking after mowing or dethatching.',
        confidence: 'medium',
        actionHref: '/lawn',
      });
    }

    if (capabilitySet.has('canCollectClippings')) {
      recommendations.push({
        id: 'lawn-bagger-ready',
        title: 'Use bagger profile for clippings and leaf runs',
        reason: 'Collection attachments reduce cleanup and help keep turf surfaces clear.',
        confidence: 'medium',
        actionHref: '/lawn',
      });
    }

    if (designDocRows.length > 0) {
      const layers = await db.select().from(designLayers).where(eq(designLayers.designDocId, designDocRows[0].id));
      const visibleLayerIds = layers.filter((layer) => layer.isVisible).map((layer) => layer.id);
      const entities = visibleLayerIds.length > 0
        ? await db.select().from(designEntities).where(inArray(designEntities.designLayerId, visibleLayerIds))
        : [];

      const maxX = garden.gridCols * garden.cellSizePx;
      const maxY = garden.gridRows * garden.cellSizePx;
      const missingLabels = entities.filter((entity) => !entity.label || !entity.label.trim()).length;
      const outOfBounds = entities.filter((entity) => {
        const geometry = JSON.parse(entity.geometryJson) as Record<string, unknown>;
        return hasOutOfBoundsGeometry(entity.entityType, geometry, maxX, maxY);
      }).length;

      if (outOfBounds > 0) {
        recommendations.push({
          id: 'design-out-of-bounds',
          title: `${outOfBounds} map element${outOfBounds === 1 ? '' : 's'} out of bounds`,
          reason: 'Out-of-bounds geometry can break area estimates and maintenance planning.',
          confidence: 'high',
          actionHref: '/?analysis=1',
        });
      }

      if (missingLabels > 0) {
        recommendations.push({
          id: 'design-missing-labels',
          title: `Label ${missingLabels} unlabeled design item${missingLabels === 1 ? '' : 's'}`,
          reason: 'Named map entities improve issue triage, cost rollups, and team communication.',
          confidence: 'medium',
          actionHref: '/?analysis=1',
        });
      }
    }

    if (recommendations.length === 0) {
      recommendations.push({
        id: 'plan-forward',
        title: 'No urgent constraints detected',
        reason: 'Use this time to seed tasks from guides and seasonal calendar windows.',
        confidence: 'low',
        actionHref: '/guides',
      });
    }

    return recommendations.slice(0, 4);
  });
};

export default recommendationsRoutes;
