/**
 * /api/v1/gardens/:id/design - Design Studio endpoints
 *
 * Manages vector design documents, layers, entities, and snapshots.
 * Implements optimistic concurrency control via revision field.
 */

import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { db } from '../db/index.js';
import {
  gardens,
  designDocs,
  designLayers,
  designEntities,
  designSnapshots,
  homesteads,
  homesteadGardens,
  parcels,
  zones,
} from '../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';

interface DesignDocRequest {
  title?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

interface DesignLayerRequest {
  layerIndex?: number;
  name?: string;
  isVisible?: boolean;
  isLocked?: boolean;
  backgroundImageUrl?: string;
  backgroundOpacity?: number;
  backgroundOffsetX?: number;
  backgroundOffsetY?: number;
  backgroundScaleX?: number;
  backgroundScaleY?: number;
  backgroundRotationDeg?: number;
}

interface DesignEntityRequest {
  designLayerId: number;
  entityType: string;
  label?: string;
  geometry?: Record<string, unknown>;
  style?: Record<string, unknown>;
  properties?: Record<string, unknown>;
}

interface DesignSnapshotRequest {
  name: string;
  description?: string;
  designState: Record<string, unknown>;
}

interface HomesteadRequest {
  name?: string;
  boundaryGeoJson?: string;
  geoOriginLat?: number | null;
  geoOriginLng?: number | null;
  geoRotationDeg?: number;
  metadata?: Record<string, unknown>;
}

interface ParcelRequest {
  name?: string;
  parcelType?: string;
  boundaryGeoJson?: string;
  centroidLat?: number | null;
  centroidLng?: number | null;
  metadata?: Record<string, unknown>;
}

interface ZoneRequest {
  parcelId?: number;
  gardenId?: number | null;
  name?: string;
  zoneType?: string;
  boundaryGeoJson?: string;
  metadata?: Record<string, unknown>;
}

type ValidationSeverity = 'high' | 'medium' | 'low';

interface DesignValidationFinding {
  id: string;
  entityId: number | null;
  severity: ValidationSeverity;
  title: string;
  detail: string;
  location: { x: number; y: number } | null;
}

interface DesignEstimateSummary {
  entityCount: number;
  totalAreaCells: number;
  totalPerimeterCells: number;
  estimatedCost: number;
  costPerCell: number;
}

type SpatialScopeType = 'homestead' | 'parcel' | 'zone';

function toValidId(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function validateSpatialScopeProperties(properties: unknown): string | null {
  if (!properties || typeof properties !== 'object') return null;

  const values = properties as Record<string, unknown>;
  if (values.spatialScopeType === undefined) return null;

  const scopeType = values.spatialScopeType;
  if (scopeType !== 'homestead' && scopeType !== 'parcel' && scopeType !== 'zone') {
    return 'spatialScopeType must be one of homestead, parcel, or zone';
  }

  if (values.spatialScopeName !== undefined && typeof values.spatialScopeName !== 'string') {
    return 'spatialScopeName must be a string';
  }

  const parcelId = values.parcelId;
  const zoneId = values.zoneId;

  if (scopeType === 'parcel') {
    if (toValidId(parcelId) == null) return 'parcelId is required for parcel scope and must be a positive integer';
    if (zoneId !== undefined) return 'zoneId is not allowed for parcel scope';
  }

  if (scopeType === 'zone') {
    if (toValidId(zoneId) == null) return 'zoneId is required for zone scope and must be a positive integer';
    if (toValidId(parcelId) == null) return 'parcelId is required for zone scope and must be a positive integer';
  }

  return null;
}

interface DesignTemplateEntity {
  entityType: string;
  label: string;
  geometry: Record<string, unknown>;
  style: Record<string, unknown>;
  properties?: Record<string, unknown>;
}

interface DesignTemplateLayer {
  name: string;
  layerIndex: number;
  isVisible: boolean;
  isLocked: boolean;
  entities: DesignTemplateEntity[];
}

interface DesignTemplateDefinition {
  key: string;
  name: string;
  description: string;
  layers: DesignTemplateLayer[];
}

const DESIGN_TEMPLATES: DesignTemplateDefinition[] = [
  {
    key: 'kitchen-beds',
    name: 'Kitchen Beds Starter',
    description: 'Three raised beds, a center path, and one herb arc near the entry.',
    layers: [],
  },
  {
    key: 'orchard-rings',
    name: 'Orchard Rings Starter',
    description: 'Orchard circles with maintenance paths and irrigation guides.',
    layers: [],
  },
];

function clampCell(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toPx(cell: number, size: number) {
  return cell * size;
}

function buildTemplateLayers(templateKey: string, gridCols: number, gridRows: number, cellSizePx: number): DesignTemplateLayer[] {
  const maxCol = Math.max(gridCols - 1, 1);
  const maxRow = Math.max(gridRows - 1, 1);

  const cx = clampCell(Math.floor(gridCols / 2), 2, maxCol - 2);
  const cy = clampCell(Math.floor(gridRows / 2), 2, maxRow - 2);

  if (templateKey === 'orchard-rings') {
    const orchardLayer: DesignTemplateLayer = {
      name: 'Orchard Trees',
      layerIndex: 0,
      isVisible: true,
      isLocked: false,
      entities: [
        {
          entityType: 'circle',
          label: 'Apple Ring',
          geometry: { x: toPx(cx - 3, cellSizePx), y: toPx(cy, cellSizePx), radius: cellSizePx * 1.6 },
          style: { fill: '#d9cfa8', stroke: '#8a7340', strokeWidth: 2, opacity: 0.65 },
        },
        {
          entityType: 'circle',
          label: 'Pear Ring',
          geometry: { x: toPx(cx + 3, cellSizePx), y: toPx(cy, cellSizePx), radius: cellSizePx * 1.6 },
          style: { fill: '#d9cfa8', stroke: '#8a7340', strokeWidth: 2, opacity: 0.65 },
        },
      ],
    };

    const pathLayer: DesignTemplateLayer = {
      name: 'Access Paths',
      layerIndex: 1,
      isVisible: true,
      isLocked: false,
      entities: [
        {
          entityType: 'polyline',
          label: 'Main Access',
          geometry: {
            points: [
              { x: toPx(1, cellSizePx), y: toPx(cy, cellSizePx) },
              { x: toPx(maxCol - 1, cellSizePx), y: toPx(cy, cellSizePx) },
            ],
          },
          style: { fill: 'none', stroke: '#6d7b62', strokeWidth: 3, opacity: 0.9 },
        },
      ],
    };

    return [orchardLayer, pathLayer];
  }

  const bedWidth = Math.max(2, Math.floor(gridCols / 7));
  const bedHeight = Math.max(2, Math.floor(gridRows / 4));

  const bedsLayer: DesignTemplateLayer = {
    name: 'Beds',
    layerIndex: 0,
    isVisible: true,
    isLocked: false,
    entities: [
      {
        entityType: 'polygon',
        label: 'Bed A',
        geometry: {
          points: [
            { x: toPx(1, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(1 + bedWidth, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(1 + bedWidth, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
            { x: toPx(1, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
          ],
        },
        style: { fill: '#8aa879', stroke: '#4b6a3f', strokeWidth: 2, opacity: 0.72 },
      },
      {
        entityType: 'polygon',
        label: 'Bed B',
        geometry: {
          points: [
            { x: toPx(3 + bedWidth, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(3 + bedWidth * 2, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(3 + bedWidth * 2, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
            { x: toPx(3 + bedWidth, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
          ],
        },
        style: { fill: '#8aa879', stroke: '#4b6a3f', strokeWidth: 2, opacity: 0.72 },
      },
      {
        entityType: 'polygon',
        label: 'Bed C',
        geometry: {
          points: [
            { x: toPx(5 + bedWidth * 2, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(5 + bedWidth * 3, cellSizePx), y: toPx(2, cellSizePx) },
            { x: toPx(5 + bedWidth * 3, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
            { x: toPx(5 + bedWidth * 2, cellSizePx), y: toPx(2 + bedHeight, cellSizePx) },
          ],
        },
        style: { fill: '#8aa879', stroke: '#4b6a3f', strokeWidth: 2, opacity: 0.72 },
      },
    ],
  };

  const pathLayer: DesignTemplateLayer = {
    name: 'Paths',
    layerIndex: 1,
    isVisible: true,
    isLocked: false,
    entities: [
      {
        entityType: 'polyline',
        label: 'Center Path',
        geometry: {
          points: [
            { x: toPx(1, cellSizePx), y: toPx(2 + bedHeight + 1, cellSizePx) },
            { x: toPx(maxCol - 1, cellSizePx), y: toPx(2 + bedHeight + 1, cellSizePx) },
          ],
        },
        style: { fill: 'none', stroke: '#7d8c6a', strokeWidth: 4, opacity: 0.9 },
      },
      {
        entityType: 'curve',
        label: 'Herb Arc',
        geometry: {
          points: [
            { x: toPx(2, cellSizePx), y: toPx(2 + bedHeight + 3, cellSizePx) },
            { x: toPx(4, cellSizePx), y: toPx(2 + bedHeight + 5, cellSizePx) },
            { x: toPx(6, cellSizePx), y: toPx(2 + bedHeight + 3, cellSizePx) },
          ],
        },
        style: { fill: 'none', stroke: '#7f9a6f', strokeWidth: 3, opacity: 0.85 },
      },
    ],
  };

  return [bedsLayer, pathLayer];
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

function polygonArea(points: Array<{ x: number; y: number }>) {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    sum += (current.x * next.y) - (next.x * current.y);
  }
  return Math.abs(sum) / 2;
}

function polylineLength(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    sum += Math.sqrt(dx * dx + dy * dy);
  }
  return sum;
}

function entityBounds(entity: { entityType: string; geometry: Record<string, unknown> }) {
  if (entity.entityType === 'circle') {
    const x = Number(entity.geometry.x);
    const y = Number(entity.geometry.y);
    const r = Number(entity.geometry.radius);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) return null;
    return { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r, centerX: x, centerY: y };
  }

  const points = normalizePoints(entity.geometry.points);
  if (!points.length) return null;
  const minX = Math.min(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxX = Math.max(...points.map((p) => p.x));
  const maxY = Math.max(...points.map((p) => p.y));
  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function entityMetrics(entity: { entityType: string; geometry: Record<string, unknown> }) {
  const points = normalizePoints(entity.geometry.points);
  if (entity.entityType === 'circle') {
    const r = Number(entity.geometry.radius);
    if (!Number.isFinite(r) || r <= 0) return { areaPx: 0, perimeterPx: 0 };
    return { areaPx: Math.PI * r * r, perimeterPx: 2 * Math.PI * r };
  }

  if (!points.length) return { areaPx: 0, perimeterPx: 0 };

  if (entity.entityType === 'polygon') {
    return {
      areaPx: polygonArea(points),
      perimeterPx: polylineLength([...points, points[0]]),
    };
  }

  return {
    areaPx: 0,
    perimeterPx: polylineLength(points),
  };
}

export default async function designRoutes(fastify: FastifyInstance) {
  async function getOrCreateDesignDoc(gardenId: number, userId: number) {
    const designs = await db
      .select()
      .from(designDocs)
      .where(and(eq(designDocs.gardenId, gardenId), eq(designDocs.userId, userId)))
      .limit(1);

    if (designs.length) return designs[0];

    const created = await db
      .insert(designDocs)
      .values({
        gardenId,
        userId,
        title: 'Garden Design',
        description: '',
        metadataJson: JSON.stringify({}),
      })
      .returning();

    return created[0];
  }

  async function getGardenById(gardenId: number) {
    const rows = await db.select().from(gardens).where(eq(gardens.id, gardenId)).limit(1);
    return rows[0] ?? null;
  }

  async function getOrCreateHomesteadForGarden(gardenId: number, userId: number) {
    const links = await db
      .select()
      .from(homesteadGardens)
      .where(and(eq(homesteadGardens.gardenId, gardenId), eq(homesteadGardens.userId, userId)))
      .limit(1);

    if (links.length) {
      const linked = await db
        .select()
        .from(homesteads)
        .where(and(eq(homesteads.id, links[0].homesteadId), eq(homesteads.userId, userId)))
        .limit(1);
      if (linked.length) return linked[0];
    }

    const garden = await getGardenById(gardenId);
    if (!garden || garden.userId !== userId) {
      return null;
    }

    const created = await db
      .insert(homesteads)
      .values({
        userId,
        name: `${garden.name} Homestead`,
        boundaryGeoJson: garden.boundaryGeoJson ?? '',
        geoOriginLat: garden.geoOriginLat,
        geoOriginLng: garden.geoOriginLng,
        geoRotationDeg: garden.geoRotationDeg ?? 0,
        metadataJson: JSON.stringify({ seedGardenId: garden.id }),
      })
      .returning();

    const homestead = created[0];

    await db.insert(homesteadGardens).values({
      homesteadId: homestead.id,
      gardenId,
      userId,
    });

    return homestead;
  }

  /**
   * GET /gardens/:gardenId/design/spatial
   * Fetch or create homestead spatial hierarchy for the garden.
   */
  fastify.get<{ Params: { gardenId: string } }>(
    '/gardens/:gardenId/design/spatial',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;

      try {
        const garden = await getGardenById(gardenId);
        if (!garden || garden.userId !== userId) {
          return reply.code(404).send({ error: 'Garden not found' });
        }

        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) {
          return reply.code(404).send({ error: 'Homestead not found for garden' });
        }

        const parcelRows = await db
          .select()
          .from(parcels)
          .where(and(eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)));

        const parcelIds = parcelRows.map((p) => p.id);
        const zoneRows = parcelIds.length
          ? await db
              .select()
              .from(zones)
              .where(and(inArray(zones.parcelId, parcelIds), eq(zones.userId, userId)))
          : [];

        return reply.send({
          homestead: {
            ...homestead,
            metadata: JSON.parse(homestead.metadataJson),
          },
          parcels: parcelRows.map((p) => ({ ...p, metadata: JSON.parse(p.metadataJson) })),
          zones: zoneRows.map((z) => ({ ...z, metadata: JSON.parse(z.metadataJson) })),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to fetch spatial hierarchy' });
      }
    }
  );

  /**
   * PUT /gardens/:gardenId/design/spatial/homestead
   * Upsert top-level homestead metadata for a garden context.
   */
  fastify.put<{
    Params: { gardenId: string };
    Body: HomesteadRequest;
  }>(
    '/gardens/:gardenId/design/spatial/homestead',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
        if (request.body.name !== undefined) updates.name = request.body.name;
        if (request.body.boundaryGeoJson !== undefined) updates.boundaryGeoJson = request.body.boundaryGeoJson;
        if (request.body.geoOriginLat !== undefined) updates.geoOriginLat = request.body.geoOriginLat;
        if (request.body.geoOriginLng !== undefined) updates.geoOriginLng = request.body.geoOriginLng;
        if (request.body.geoRotationDeg !== undefined) updates.geoRotationDeg = request.body.geoRotationDeg;
        if (request.body.metadata !== undefined) updates.metadataJson = JSON.stringify(request.body.metadata ?? {});

        const updatedRows = await db
          .update(homesteads)
          .set(updates)
          .where(and(eq(homesteads.id, homestead.id), eq(homesteads.userId, userId)))
          .returning();

        const updated = updatedRows[0];
        return reply.send({
          ...updated,
          metadata: JSON.parse(updated.metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to update homestead' });
      }
    }
  );

  fastify.post<{
    Params: { gardenId: string };
    Body: ParcelRequest;
  }>(
    '/gardens/:gardenId/design/spatial/parcels',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const createdRows = await db
          .insert(parcels)
          .values({
            homesteadId: homestead.id,
            userId,
            name: request.body.name ?? 'Parcel',
            parcelType: request.body.parcelType ?? 'general',
            boundaryGeoJson: request.body.boundaryGeoJson ?? '',
            centroidLat: request.body.centroidLat ?? null,
            centroidLng: request.body.centroidLng ?? null,
            metadataJson: JSON.stringify(request.body.metadata ?? {}),
          })
          .returning();

        const created = createdRows[0];
        return reply.code(201).send({
          ...created,
          metadata: JSON.parse(created.metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to create parcel' });
      }
    }
  );

  fastify.put<{
    Params: { gardenId: string; parcelId: string };
    Body: ParcelRequest;
  }>(
    '/gardens/:gardenId/design/spatial/parcels/:parcelId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const parcelId = parseInt(request.params.parcelId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const existing = await db
          .select()
          .from(parcels)
          .where(and(eq(parcels.id, parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
          .limit(1);

        if (!existing.length) return reply.code(404).send({ error: 'Parcel not found' });

        const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
        if (request.body.name !== undefined) updates.name = request.body.name;
        if (request.body.parcelType !== undefined) updates.parcelType = request.body.parcelType;
        if (request.body.boundaryGeoJson !== undefined) updates.boundaryGeoJson = request.body.boundaryGeoJson;
        if (request.body.centroidLat !== undefined) updates.centroidLat = request.body.centroidLat;
        if (request.body.centroidLng !== undefined) updates.centroidLng = request.body.centroidLng;
        if (request.body.metadata !== undefined) updates.metadataJson = JSON.stringify(request.body.metadata ?? {});

        const updatedRows = await db
          .update(parcels)
          .set(updates)
          .where(eq(parcels.id, parcelId))
          .returning();

        const updated = updatedRows[0];
        return reply.send({
          ...updated,
          metadata: JSON.parse(updated.metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to update parcel' });
      }
    }
  );

  fastify.delete<{
    Params: { gardenId: string; parcelId: string };
  }>(
    '/gardens/:gardenId/design/spatial/parcels/:parcelId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const parcelId = parseInt(request.params.parcelId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const deletedRows = await db
          .delete(parcels)
          .where(and(eq(parcels.id, parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
          .returning();

        if (!deletedRows.length) return reply.code(404).send({ error: 'Parcel not found' });
        return reply.send({ success: true, id: parcelId });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to delete parcel' });
      }
    }
  );

  fastify.post<{
    Params: { gardenId: string };
    Body: ZoneRequest;
  }>(
    '/gardens/:gardenId/design/spatial/zones',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });
        if (request.body.parcelId == null) return reply.code(400).send({ error: 'parcelId is required' });

        const parcelRows = await db
          .select()
          .from(parcels)
          .where(and(eq(parcels.id, request.body.parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
          .limit(1);
        if (!parcelRows.length) return reply.code(404).send({ error: 'Parcel not found' });

        const createdRows = await db
          .insert(zones)
          .values({
            parcelId: request.body.parcelId,
            gardenId: request.body.gardenId ?? gardenId,
            userId,
            name: request.body.name ?? 'Zone',
            zoneType: request.body.zoneType ?? 'general',
            boundaryGeoJson: request.body.boundaryGeoJson ?? '',
            metadataJson: JSON.stringify(request.body.metadata ?? {}),
          })
          .returning();

        const created = createdRows[0];
        return reply.code(201).send({
          ...created,
          metadata: JSON.parse(created.metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to create zone' });
      }
    }
  );

  fastify.put<{
    Params: { gardenId: string; zoneId: string };
    Body: ZoneRequest;
  }>(
    '/gardens/:gardenId/design/spatial/zones/:zoneId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const zoneId = parseInt(request.params.zoneId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const existingRows = await db
          .select()
          .from(zones)
          .where(and(eq(zones.id, zoneId), eq(zones.userId, userId)))
          .limit(1);

        if (!existingRows.length) return reply.code(404).send({ error: 'Zone not found' });

        const existing = existingRows[0];
        const parcelRows = await db
          .select()
          .from(parcels)
          .where(and(eq(parcels.id, existing.parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
          .limit(1);

        if (!parcelRows.length) return reply.code(404).send({ error: 'Zone not found in homestead' });

        let nextParcelId = existing.parcelId;
        if (request.body.parcelId !== undefined) {
          const targetParcel = await db
            .select()
            .from(parcels)
            .where(and(eq(parcels.id, request.body.parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
            .limit(1);
          if (!targetParcel.length) return reply.code(404).send({ error: 'Target parcel not found' });
          nextParcelId = request.body.parcelId;
        }

        const updates: Record<string, unknown> = {
          updatedAt: new Date().toISOString(),
          parcelId: nextParcelId,
        };
        if (request.body.gardenId !== undefined) updates.gardenId = request.body.gardenId;
        if (request.body.name !== undefined) updates.name = request.body.name;
        if (request.body.zoneType !== undefined) updates.zoneType = request.body.zoneType;
        if (request.body.boundaryGeoJson !== undefined) updates.boundaryGeoJson = request.body.boundaryGeoJson;
        if (request.body.metadata !== undefined) updates.metadataJson = JSON.stringify(request.body.metadata ?? {});

        const updatedRows = await db.update(zones).set(updates).where(eq(zones.id, zoneId)).returning();
        const updated = updatedRows[0];
        return reply.send({
          ...updated,
          metadata: JSON.parse(updated.metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to update zone' });
      }
    }
  );

  fastify.delete<{
    Params: { gardenId: string; zoneId: string };
  }>(
    '/gardens/:gardenId/design/spatial/zones/:zoneId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const zoneId = parseInt(request.params.zoneId);
      const userId = 1;

      try {
        const homestead = await getOrCreateHomesteadForGarden(gardenId, userId);
        if (!homestead) return reply.code(404).send({ error: 'Homestead not found for garden' });

        const existing = await db
          .select()
          .from(zones)
          .where(and(eq(zones.id, zoneId), eq(zones.userId, userId)))
          .limit(1);
        if (!existing.length) return reply.code(404).send({ error: 'Zone not found' });

        const parcelRows = await db
          .select()
          .from(parcels)
          .where(and(eq(parcels.id, existing[0].parcelId), eq(parcels.homesteadId, homestead.id), eq(parcels.userId, userId)))
          .limit(1);
        if (!parcelRows.length) return reply.code(404).send({ error: 'Zone not found in homestead' });

        await db.delete(zones).where(eq(zones.id, zoneId));
        return reply.send({ success: true, id: zoneId });
      } catch (error: unknown) {
        fastify.log.error(error);
        return reply.code(500).send({ error: 'Failed to delete zone' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design
   * Fetch or create default design document for garden
   */
  fastify.get<{ Params: { gardenId: string } }>(
    '/gardens/:gardenId/design',
    async (request: FastifyRequest<{ Params: { gardenId: string } }>, reply: FastifyReply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1; // TODO: from auth context

      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);

        // Fetch associated layers and entities
        const layers = await db
          .select()
          .from(designLayers)
          .where(eq(designLayers.designDocId, doc.id));

        const layerIds = layers.map((l) => l.id);
        const entities =
          layerIds.length > 0
            ? await db
                .select()
                .from(designEntities)
                .where(inArray(designEntities.designLayerId, layerIds))
            : [];

        return reply.send({
          doc: {
            ...doc,
            metadata: JSON.parse(doc.metadataJson),
          },
          layers: layers.map((l) => ({
            ...l,
          })),
          entities: entities.map((e) => ({
            ...e,
            geometry: JSON.parse(e.geometryJson),
            style: JSON.parse(e.styleJson),
            properties: JSON.parse(e.propertiesJson),
          })),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to fetch design' });
      }
    }
  );

  /**
   * PUT /gardens/:gardenId/design
   * Update design document with revision conflict checking
   */
  fastify.put<{
    Params: { gardenId: string };
    Body: DesignDocRequest & { revision: number };
  }>(
    '/gardens/:gardenId/design',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string };
        Body: DesignDocRequest & { revision: number };
      }>,
      reply: FastifyReply
    ) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1; // TODO: from auth context
      const { revision, ...updates } = request.body;

      try {
        // Fetch current design
        const designs = await db
          .select()
          .from(designDocs)
          .where(and(eq(designDocs.gardenId, gardenId), eq(designDocs.userId, userId)))
          .limit(1);

        if (!designs.length) {
          return reply.code(404).send({ error: 'Design not found' });
        }

        const current = designs[0];

        // Check revision conflict
        if (current.revision !== revision) {
          return reply.code(409).send({
            error: 'Design revision conflict',
            code: 'CONFLICT_REVISION',
            currentRevision: current.revision,
          });
        }

        // Update with incremented revision
        const updated = await db
          .update(designDocs)
          .set({
            ...updates,
            revision: current.revision + 1,
            metadataJson:
              updates.metadata !== undefined ? JSON.stringify(updates.metadata) : current.metadataJson,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(designDocs.id, current.id))
          .returning();

        return reply.send({
          ...updated[0],
          metadata: JSON.parse(updated[0].metadataJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to update design' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/layers
   * Create a new design layer
   */
  fastify.post<{
    Params: { gardenId: string };
    Body: DesignLayerRequest;
  }>(
    '/gardens/:gardenId/design/layers',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string };
        Body: DesignLayerRequest;
      }>,
      reply: FastifyReply
    ) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1; // TODO: from auth context

      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);

        const created = await db
          .insert(designLayers)
          .values({
            designDocId: doc.id,
            userId,
            ...request.body,
          })
          .returning();

        return reply.send(created[0]);
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to create layer' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/templates
   * List starter design templates
   */
  fastify.get<{ Params: { gardenId: string } }>(
    '/gardens/:gardenId/design/templates',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      try {
        const garden = await getGardenById(gardenId);
        if (!garden) return reply.code(404).send({ error: 'Garden not found' });

        return reply.send({
          templates: DESIGN_TEMPLATES.map((template) => ({
            key: template.key,
            name: template.name,
            description: template.description,
          })),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to list templates' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/templates/:templateKey/apply
   * Apply a starter template to a design
   */
  fastify.post<{
    Params: { gardenId: string; templateKey: string };
    Body: { replaceExisting?: boolean };
  }>(
    '/gardens/:gardenId/design/templates/:templateKey/apply',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const templateKey = request.params.templateKey;
      const replaceExisting = Boolean(request.body?.replaceExisting);
      const userId = 1;

      try {
        const garden = await getGardenById(gardenId);
        if (!garden) return reply.code(404).send({ error: 'Garden not found' });

        const template = DESIGN_TEMPLATES.find((candidate) => candidate.key === templateKey);
        if (!template) return reply.code(404).send({ error: 'Template not found' });

        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const existingLayers = await db.select().from(designLayers).where(eq(designLayers.designDocId, doc.id));

        if (replaceExisting && existingLayers.length > 0) {
          const existingLayerIds = existingLayers.map((layer) => layer.id);
          if (existingLayerIds.length > 0) {
            await db.delete(designEntities).where(inArray(designEntities.designLayerId, existingLayerIds));
          }
          await db.delete(designLayers).where(eq(designLayers.designDocId, doc.id));
        }

        const resolvedTemplateLayers = buildTemplateLayers(
          template.key,
          garden.gridCols,
          garden.gridRows,
          garden.cellSizePx,
        );

        const createdLayers: Array<any> = [];
        const createdEntities: Array<any> = [];

        for (const layerDef of resolvedTemplateLayers) {
          const layerRows = await db
            .insert(designLayers)
            .values({
              designDocId: doc.id,
              userId,
              name: layerDef.name,
              layerIndex: layerDef.layerIndex,
              isVisible: layerDef.isVisible,
              isLocked: layerDef.isLocked,
            })
            .returning();

          const layer = layerRows[0];
          createdLayers.push(layer);

          for (const entityDef of layerDef.entities) {
            const entityRows = await db
              .insert(designEntities)
              .values({
                designLayerId: layer.id,
                userId,
                entityType: entityDef.entityType,
                label: entityDef.label,
                geometryJson: JSON.stringify(entityDef.geometry),
                styleJson: JSON.stringify(entityDef.style),
                propertiesJson: JSON.stringify(entityDef.properties || {}),
              })
              .returning();

            const entity = entityRows[0];
            createdEntities.push({
              ...entity,
              geometry: JSON.parse(entity.geometryJson),
              style: JSON.parse(entity.styleJson),
              properties: JSON.parse(entity.propertiesJson),
            });
          }
        }

        return reply.send({
          appliedTemplateKey: template.key,
          layers: createdLayers,
          entities: createdEntities,
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to apply template' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/layers/:layerId/background
   * Update layer background import/calibration metadata
   */
  fastify.post<{
    Params: { gardenId: string; layerId: string };
    Body: Pick<
      DesignLayerRequest,
      | 'backgroundImageUrl'
      | 'backgroundOpacity'
      | 'backgroundOffsetX'
      | 'backgroundOffsetY'
      | 'backgroundScaleX'
      | 'backgroundScaleY'
      | 'backgroundRotationDeg'
    >;
  }>(
    '/gardens/:gardenId/design/layers/:layerId/background',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const layerId = parseInt(request.params.layerId);
      const userId = 1;

      try {
        const layerRows = await db.select().from(designLayers).where(eq(designLayers.id, layerId)).limit(1);
        if (!layerRows.length) return reply.code(404).send({ error: 'Layer not found' });

        const layer = layerRows[0];
        const docRows = await db.select().from(designDocs).where(eq(designDocs.id, layer.designDocId)).limit(1);
        if (!docRows.length || docRows[0].gardenId !== gardenId || docRows[0].userId !== userId) {
          return reply.code(404).send({ error: 'Layer not found for garden' });
        }

        const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
        if (request.body.backgroundImageUrl !== undefined) updates.backgroundImageUrl = request.body.backgroundImageUrl;
        if (request.body.backgroundOpacity !== undefined) updates.backgroundOpacity = request.body.backgroundOpacity;
        if (request.body.backgroundOffsetX !== undefined) updates.backgroundOffsetX = request.body.backgroundOffsetX;
        if (request.body.backgroundOffsetY !== undefined) updates.backgroundOffsetY = request.body.backgroundOffsetY;
        if (request.body.backgroundScaleX !== undefined) updates.backgroundScaleX = request.body.backgroundScaleX;
        if (request.body.backgroundScaleY !== undefined) updates.backgroundScaleY = request.body.backgroundScaleY;
        if (request.body.backgroundRotationDeg !== undefined) updates.backgroundRotationDeg = request.body.backgroundRotationDeg;

        const updatedRows = await db.update(designLayers).set(updates).where(eq(designLayers.id, layerId)).returning();
        return reply.send(updatedRows[0]);
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to update layer background' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/validate
   * Run rule-based design validation on current layers/entities
   */
  fastify.get<{ Params: { gardenId: string } }>(
    '/gardens/:gardenId/design/validate',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;

      try {
        const garden = await getGardenById(gardenId);
        if (!garden || garden.userId !== userId) return reply.code(404).send({ error: 'Garden not found' });

        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const layers = await db.select().from(designLayers).where(eq(designLayers.designDocId, doc.id));
        const layerIds = layers.map((layer) => layer.id);
        const entities = layerIds.length
          ? await db.select().from(designEntities).where(inArray(designEntities.designLayerId, layerIds))
          : [];

        const canvasMaxX = garden.gridCols * garden.cellSizePx;
        const canvasMaxY = garden.gridRows * garden.cellSizePx;
        const findings: DesignValidationFinding[] = [];

        const parsed = entities.map((entity) => ({
          ...entity,
          geometry: JSON.parse(entity.geometryJson) as Record<string, unknown>,
          style: JSON.parse(entity.styleJson) as Record<string, unknown>,
          properties: JSON.parse(entity.propertiesJson) as Record<string, unknown>,
        }));

        for (const entity of parsed) {
          const bounds = entityBounds(entity);
          if (!bounds) {
            findings.push({
              id: `invalid-geometry-${entity.id}`,
              entityId: entity.id,
              severity: 'high',
              title: 'Invalid geometry',
              detail: 'Entity geometry is incomplete and cannot be rendered reliably.',
              location: null,
            });
            continue;
          }

          if (bounds.minX < 0 || bounds.minY < 0 || bounds.maxX > canvasMaxX || bounds.maxY > canvasMaxY) {
            findings.push({
              id: `out-of-bounds-${entity.id}`,
              entityId: entity.id,
              severity: 'high',
              title: 'Entity out of bounds',
              detail: 'Entity extends outside the current garden canvas.',
              location: { x: bounds.centerX, y: bounds.centerY },
            });
          }

          const widthCells = (bounds.maxX - bounds.minX) / garden.cellSizePx;
          const heightCells = (bounds.maxY - bounds.minY) / garden.cellSizePx;
          if (widthCells < 0.5 || heightCells < 0.5) {
            findings.push({
              id: `tiny-entity-${entity.id}`,
              entityId: entity.id,
              severity: 'medium',
              title: 'Very small entity',
              detail: 'Entity is smaller than half a cell and may be hard to maintain.',
              location: { x: bounds.centerX, y: bounds.centerY },
            });
          }

          if (!entity.label || !entity.label.trim()) {
            findings.push({
              id: `missing-label-${entity.id}`,
              entityId: entity.id,
              severity: 'low',
              title: 'Missing label',
              detail: 'Label this entity for clearer planning and reporting.',
              location: { x: bounds.centerX, y: bounds.centerY },
            });
          }
        }

        for (let i = 0; i < parsed.length; i++) {
          const a = entityBounds(parsed[i]);
          if (!a) continue;
          for (let j = i + 1; j < parsed.length; j++) {
            const b = entityBounds(parsed[j]);
            if (!b) continue;
            const overlap = !(a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY);
            if (!overlap) continue;

            findings.push({
              id: `overlap-${parsed[i].id}-${parsed[j].id}`,
              entityId: parsed[i].id,
              severity: 'medium',
              title: 'Potential overlap',
              detail: `Entities ${parsed[i].id} and ${parsed[j].id} overlap and may conflict in placement.`,
              location: { x: (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) / 2, y: (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2 },
            });
          }
        }

        return reply.send({
          generatedAt: new Date().toISOString(),
          summary: {
            totalFindings: findings.length,
            high: findings.filter((item) => item.severity === 'high').length,
            medium: findings.filter((item) => item.severity === 'medium').length,
            low: findings.filter((item) => item.severity === 'low').length,
          },
          findings,
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to validate design' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/estimate
   * Compute area/perimeter/count and cost rollups for current design entities
   */
  fastify.get<{ Params: { gardenId: string }; Querystring: { costPerCell?: string } }>(
    '/gardens/:gardenId/design/estimate',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1;
      const costPerCell = Math.max(0, Number(request.query.costPerCell ?? '2.5'));

      try {
        const garden = await getGardenById(gardenId);
        if (!garden || garden.userId !== userId) return reply.code(404).send({ error: 'Garden not found' });

        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const layers = await db.select().from(designLayers).where(eq(designLayers.designDocId, doc.id));
        const visibleLayerIds = layers.filter((layer) => layer.isVisible).map((layer) => layer.id);
        const entities = visibleLayerIds.length
          ? await db.select().from(designEntities).where(inArray(designEntities.designLayerId, visibleLayerIds))
          : [];

        const factor = garden.cellSizePx * garden.cellSizePx;
        const estimates = entities.map((entity) => {
          const geometry = JSON.parse(entity.geometryJson) as Record<string, unknown>;
          const metrics = entityMetrics({ entityType: entity.entityType, geometry });
          const areaCells = factor > 0 ? metrics.areaPx / factor : 0;
          const perimeterCells = garden.cellSizePx > 0 ? metrics.perimeterPx / garden.cellSizePx : 0;
          const estimatedCost = areaCells * costPerCell;

          return {
            entityId: entity.id,
            label: entity.label || `Entity ${entity.id}`,
            entityType: entity.entityType,
            areaCells: Number(areaCells.toFixed(2)),
            perimeterCells: Number(perimeterCells.toFixed(2)),
            estimatedCost: Number(estimatedCost.toFixed(2)),
          };
        });

        const summary: DesignEstimateSummary = {
          entityCount: estimates.length,
          totalAreaCells: Number(estimates.reduce((sum, item) => sum + item.areaCells, 0).toFixed(2)),
          totalPerimeterCells: Number(estimates.reduce((sum, item) => sum + item.perimeterCells, 0).toFixed(2)),
          estimatedCost: Number(estimates.reduce((sum, item) => sum + item.estimatedCost, 0).toFixed(2)),
          costPerCell,
        };

        return reply.send({ generatedAt: new Date().toISOString(), summary, estimates });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to estimate design' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/entities
   * Create a new design entity
   */
  fastify.post<{
    Params: { gardenId: string };
    Body: DesignEntityRequest;
  }>(
    '/gardens/:gardenId/design/entities',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string };
        Body: DesignEntityRequest;
      }>,
      reply: FastifyReply
    ) => {
      const userId = 1; // TODO: from auth context

      try {
        const { designLayerId, ...entityData } = request.body;

        const spatialPropertiesError = validateSpatialScopeProperties(entityData.properties);
        if (spatialPropertiesError) {
          return reply.code(400).send({ error: `Invalid spatial scope properties: ${spatialPropertiesError}` });
        }

        // Verify layer exists
        const layers = await db.select().from(designLayers).where(eq(designLayers.id, designLayerId)).limit(1);

        if (!layers.length) {
          return reply.code(404).send({ error: 'Layer not found' });
        }

        const created = await db
          .insert(designEntities)
          .values({
            designLayerId,
            userId,
            entityType: entityData.entityType,
            label: entityData.label || '',
            geometryJson: JSON.stringify(entityData.geometry || {}),
            styleJson: JSON.stringify(entityData.style || {}),
            propertiesJson: JSON.stringify(entityData.properties || {}),
          })
          .returning();

        const result = created[0];
        return reply.send({
          ...result,
          geometry: JSON.parse(result.geometryJson),
          style: JSON.parse(result.styleJson),
          properties: JSON.parse(result.propertiesJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to create entity' });
      }
    }
  );

  /**
   * PUT /gardens/:gardenId/design/entities/:entityId
   * Update a design entity
   */
  fastify.put<{
    Params: { gardenId: string; entityId: string };
    Body: Partial<DesignEntityRequest>;
  }>(
    '/gardens/:gardenId/design/entities/:entityId',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string; entityId: string };
        Body: Partial<DesignEntityRequest>;
      }>,
      reply: FastifyReply
    ) => {
      const entityId = parseInt(request.params.entityId);

      try {
        // Fetch current entity
        const entities = await db.select().from(designEntities).where(eq(designEntities.id, entityId)).limit(1);

        if (!entities.length) {
          return reply.code(404).send({ error: 'Entity not found' });
        }

        const current = entities[0];
        const updates: any = {};

        if (request.body.properties !== undefined) {
          const spatialPropertiesError = validateSpatialScopeProperties(request.body.properties);
          if (spatialPropertiesError) {
            return reply.code(400).send({ error: `Invalid spatial scope properties: ${spatialPropertiesError}` });
          }
        }

        if (request.body.label !== undefined) updates.label = request.body.label;
        if (request.body.geometry !== undefined) updates.geometryJson = JSON.stringify(request.body.geometry);
        if (request.body.style !== undefined) updates.styleJson = JSON.stringify(request.body.style);
        if (request.body.properties !== undefined) updates.propertiesJson = JSON.stringify(request.body.properties);

        updates.updatedAt = new Date().toISOString();

        const updated = await db.update(designEntities).set(updates).where(eq(designEntities.id, entityId)).returning();

        const result = updated[0];
        return reply.send({
          ...result,
          geometry: JSON.parse(result.geometryJson),
          style: JSON.parse(result.styleJson),
          properties: JSON.parse(result.propertiesJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to update entity' });
      }
    }
  );

  /**
   * DELETE /gardens/:gardenId/design/entities/:entityId
   * Delete a design entity
   */
  fastify.delete<{
    Params: { gardenId: string; entityId: string };
  }>(
    '/gardens/:gardenId/design/entities/:entityId',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string; entityId: string };
      }>,
      reply: FastifyReply
    ) => {
      const entityId = parseInt(request.params.entityId);

      try {
        const entities = await db.select().from(designEntities).where(eq(designEntities.id, entityId)).limit(1);

        if (!entities.length) {
          return reply.code(404).send({ error: 'Entity not found' });
        }

        await db.delete(designEntities).where(eq(designEntities.id, entityId));

        return reply.send({ success: true, id: entityId });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to delete entity' });
      }
    }
  );

  /**
   * PUT /gardens/:gardenId/design/layers/:layerId
   * Update a design layer
   */
  fastify.put<{
    Params: { gardenId: string; layerId: string };
    Body: Partial<DesignLayerRequest>;
  }>(
    '/gardens/:gardenId/design/layers/:layerId',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string; layerId: string };
        Body: Partial<DesignLayerRequest>;
      }>,
      reply: FastifyReply
    ) => {
      const layerId = parseInt(request.params.layerId);

      try {
        const layers = await db.select().from(designLayers).where(eq(designLayers.id, layerId)).limit(1);

        if (!layers.length) {
          return reply.code(404).send({ error: 'Layer not found' });
        }

        const updates: any = {};

        if (request.body.name !== undefined) updates.name = request.body.name;
        if (request.body.isVisible !== undefined) updates.isVisible = request.body.isVisible;
        if (request.body.isLocked !== undefined) updates.isLocked = request.body.isLocked;
        if (request.body.layerIndex !== undefined) updates.layerIndex = request.body.layerIndex;
        if (request.body.backgroundImageUrl !== undefined) updates.backgroundImageUrl = request.body.backgroundImageUrl;
        if (request.body.backgroundOpacity !== undefined) updates.backgroundOpacity = request.body.backgroundOpacity;
        if (request.body.backgroundOffsetX !== undefined) updates.backgroundOffsetX = request.body.backgroundOffsetX;
        if (request.body.backgroundOffsetY !== undefined) updates.backgroundOffsetY = request.body.backgroundOffsetY;
        if (request.body.backgroundScaleX !== undefined) updates.backgroundScaleX = request.body.backgroundScaleX;
        if (request.body.backgroundScaleY !== undefined) updates.backgroundScaleY = request.body.backgroundScaleY;
        if (request.body.backgroundRotationDeg !== undefined) updates.backgroundRotationDeg = request.body.backgroundRotationDeg;

        updates.updatedAt = new Date().toISOString();

        const updated = await db.update(designLayers).set(updates).where(eq(designLayers.id, layerId)).returning();

        return reply.send(updated[0]);
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to update layer' });
      }
    }
  );

  /**
   * DELETE /gardens/:gardenId/design/layers/:layerId
   * Delete a design layer (cascade deletes entities)
   */
  fastify.delete<{
    Params: { gardenId: string; layerId: string };
  }>(
    '/gardens/:gardenId/design/layers/:layerId',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string; layerId: string };
      }>,
      reply: FastifyReply
    ) => {
      const layerId = parseInt(request.params.layerId);

      try {
        const layers = await db.select().from(designLayers).where(eq(designLayers.id, layerId)).limit(1);

        if (!layers.length) {
          return reply.code(404).send({ error: 'Layer not found' });
        }

        // Delete all entities in layer first
        await db.delete(designEntities).where(eq(designEntities.designLayerId, layerId));

        // Then delete layer
        await db.delete(designLayers).where(eq(designLayers.id, layerId));

        return reply.send({ success: true, id: layerId });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to delete layer' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/snapshots
   * Create a snapshot of current design state
   */
  fastify.post<{
    Params: { gardenId: string };
    Body: DesignSnapshotRequest;
  }>(
    '/gardens/:gardenId/design/snapshots',
    async (
      request: FastifyRequest<{
        Params: { gardenId: string };
        Body: DesignSnapshotRequest;
      }>,
      reply: FastifyReply
    ) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1; // TODO: from auth context

      try {
        const designs = await db
          .select()
          .from(designDocs)
          .where(and(eq(designDocs.gardenId, gardenId), eq(designDocs.userId, userId)))
          .limit(1);

        if (!designs.length) {
          return reply.code(404).send({ error: 'Design not found' });
        }

        const created = await db
          .insert(designSnapshots)
          .values({
            designDocId: designs[0].id,
            userId,
            name: request.body.name,
            description: request.body.description || '',
            designStateJson: JSON.stringify(request.body.designState),
          })
          .returning();

        const result = created[0];
        return reply.send({
          ...result,
          designState: JSON.parse(result.designStateJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to create snapshot' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/snapshots
   * List all snapshots for the garden's design doc.
   */
  fastify.get<{ Params: { gardenId: string } }>(
    '/gardens/:gardenId/design/snapshots',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const userId = 1; // TODO: from auth context
      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const rows = await db
          .select()
          .from(designSnapshots)
          .where(eq(designSnapshots.designDocId, doc.id))
          .orderBy(designSnapshots.createdAt);
        return reply.send({
          snapshots: rows.map((r) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            createdAt: r.createdAt,
            layerCount: countLayersInState(r.designStateJson),
            entityCount: countEntitiesInState(r.designStateJson),
          })),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to list snapshots' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/snapshots/:snapshotId
   * Retrieve a single snapshot with its full design state.
   */
  fastify.get<{ Params: { gardenId: string; snapshotId: string } }>(
    '/gardens/:gardenId/design/snapshots/:snapshotId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const snapshotId = parseInt(request.params.snapshotId);
      const userId = 1; // TODO: from auth context
      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const rows = await db
          .select()
          .from(designSnapshots)
          .where(and(eq(designSnapshots.id, snapshotId), eq(designSnapshots.designDocId, doc.id)))
          .limit(1);
        if (!rows.length) return reply.code(404).send({ error: 'Snapshot not found' });
        const r = rows[0];
        return reply.send({
          id: r.id,
          name: r.name,
          description: r.description,
          createdAt: r.createdAt,
          designState: JSON.parse(r.designStateJson),
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to retrieve snapshot' });
      }
    }
  );

  /**
   * POST /gardens/:gardenId/design/snapshots/:snapshotId/restore
   * Restore a snapshot's design state back into the live design doc,
   * replacing the doc's current layers/entities.
   *
   * The snapshot's designState must follow the canonical structured shape:
   *   { layers: [{ name, layerIndex, isVisible, isLocked,
   *                entities: [{ entityType, label, geometry, style, properties }] }] }
   * Free-form/opaque snapshots cannot be restored and return 422.
   */
  fastify.post<{ Params: { gardenId: string; snapshotId: string } }>(
    '/gardens/:gardenId/design/snapshots/:snapshotId/restore',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const snapshotId = parseInt(request.params.snapshotId);
      const userId = 1; // TODO: from auth context
      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const rows = await db
          .select()
          .from(designSnapshots)
          .where(and(eq(designSnapshots.id, snapshotId), eq(designSnapshots.designDocId, doc.id)))
          .limit(1);
        if (!rows.length) return reply.code(404).send({ error: 'Snapshot not found' });

        const state = JSON.parse(rows[0].designStateJson) as { layers?: unknown[] };
        const layers = Array.isArray(state.layers) ? (state.layers as any[]) : null;
        if (!layers) {
          return reply.code(422).send({
            error: 'Snapshot is not in the canonical structured shape and cannot be restored',
            hint: 'Snapshot must contain { layers: [{ name, layerIndex, isVisible, isLocked, entities: [...] }] }',
          });
        }

        // Replace existing layers/entities for this doc.
        const existing = await db
          .select({ id: designLayers.id })
          .from(designLayers)
          .where(eq(designLayers.designDocId, doc.id));
        if (existing.length) {
          await db
            .delete(designEntities)
            .where(inArray(designEntities.designLayerId, existing.map((l) => l.id)));
          await db.delete(designLayers).where(eq(designLayers.designDocId, doc.id));
        }

        let restoredLayers = 0;
        let restoredEntities = 0;
        for (const layerDef of layers) {
          const layerRows = await db
            .insert(designLayers)
            .values({
              designDocId: doc.id,
              userId,
              name: layerDef.name ?? 'Layer',
              layerIndex: typeof layerDef.layerIndex === 'number' ? layerDef.layerIndex : 0,
              isVisible: layerDef.isVisible !== false,
              isLocked: Boolean(layerDef.isLocked),
            })
            .returning();
          restoredLayers++;
          const layer = layerRows[0];
          const entities = Array.isArray(layerDef.entities) ? layerDef.entities : [];
          for (const e of entities as any[]) {
            await db.insert(designEntities).values({
              designLayerId: layer.id,
              userId,
              entityType: e.entityType ?? 'unknown',
              label: e.label ?? '',
              geometryJson: JSON.stringify(e.geometry ?? {}),
              styleJson: JSON.stringify(e.style ?? {}),
              propertiesJson: JSON.stringify(e.properties ?? {}),
            });
            restoredEntities++;
          }
        }

        return reply.send({
          restored: true,
          snapshotId,
          restoredLayers,
          restoredEntities,
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to restore snapshot' });
      }
    }
  );

  /**
   * GET /gardens/:gardenId/design/snapshots/:aId/compare/:bId
   * Structural comparison between two snapshots.
   */
  fastify.get<{ Params: { gardenId: string; aId: string; bId: string } }>(
    '/gardens/:gardenId/design/snapshots/:aId/compare/:bId',
    async (request, reply) => {
      const gardenId = parseInt(request.params.gardenId);
      const aId = parseInt(request.params.aId);
      const bId = parseInt(request.params.bId);
      const userId = 1; // TODO: from auth context
      try {
        const doc = await getOrCreateDesignDoc(gardenId, userId);
        const fetch = async (id: number) => {
          const r = await db
            .select()
            .from(designSnapshots)
            .where(and(eq(designSnapshots.id, id), eq(designSnapshots.designDocId, doc.id)))
            .limit(1);
          return r[0];
        };
        const a = await fetch(aId);
        const b = await fetch(bId);
        if (!a) return reply.code(404).send({ error: `Snapshot ${aId} not found` });
        if (!b) return reply.code(404).send({ error: `Snapshot ${bId} not found` });

        const stateA = JSON.parse(a.designStateJson) as { layers?: any[] };
        const stateB = JSON.parse(b.designStateJson) as { layers?: any[] };
        const layersA = Array.isArray(stateA.layers) ? stateA.layers : [];
        const layersB = Array.isArray(stateB.layers) ? stateB.layers : [];

        const namesA = layersA.map((l) => l.name);
        const namesB = layersB.map((l) => l.name);
        const added = namesB.filter((n) => !namesA.includes(n));
        const removed = namesA.filter((n) => !namesB.includes(n));
        const common = namesA.filter((n) => namesB.includes(n));

        const entityCountA = layersA.reduce((s, l) => s + (l.entities?.length ?? 0), 0);
        const entityCountB = layersB.reduce((s, l) => s + (l.entities?.length ?? 0), 0);

        const entityCountDelta: Record<string, number> = {};
        for (const n of common) {
          const ea = (layersA.find((l) => l.name === n)?.entities ?? []).length;
          const eb = (layersB.find((l) => l.name === n)?.entities ?? []).length;
          if (ea !== eb) entityCountDelta[n] = eb - ea;
        }

        const stateDiff = diffJson(stateA, stateB, 50);

        return reply.send({
          snapshotA: { id: a.id, name: a.name, layerCount: layersA.length, entityCount: entityCountA },
          snapshotB: { id: b.id, name: b.name, layerCount: layersB.length, entityCount: entityCountB },
          layerDelta: { added, removed, common, entityCountDelta },
          stateDiff,
        });
      } catch (error: unknown) {
        fastify.log.error(error);
        reply.code(500).send({ error: 'Failed to compare snapshots' });
      }
    }
  );
}

/** Count layers in a stored design-state JSON string (0 for opaque blobs). */
function countLayersInState(json: string): number {
  try {
    const s = JSON.parse(json) as { layers?: unknown[] };
    return Array.isArray(s.layers) ? s.layers.length : 0;
  } catch {
    return 0;
  }
}

/** Count entities in a stored design-state JSON string (0 for opaque blobs). */
function countEntitiesInState(json: string): number {
  try {
    const s = JSON.parse(json) as { layers?: any[] };
    return Array.isArray(s.layers) ? s.layers.reduce((n, l) => n + (l.entities?.length ?? 0), 0) : 0;
  } catch {
    return 0;
  }
}

/** Minimal structural JSON diff. Returns up to `cap` change entries. */
function diffJson(a: unknown, b: unknown, cap = 50): Array<{
  path: string;
  type: 'added' | 'removed' | 'changed';
  from?: unknown;
  to?: unknown;
}> {
  const changes: Array<{
    path: string;
    type: 'added' | 'removed' | 'changed';
    from?: unknown;
    to?: unknown;
  }> = [];
  const walk = (x: unknown, y: unknown, path: string) => {
    if (changes.length >= cap) return;
    if (typeof x !== typeof y) {
      changes.push({ path, type: 'changed', from: x, to: y });
      return;
    }
    if (x === null || y === null || typeof x !== 'object') {
      if (JSON.stringify(x) !== JSON.stringify(y)) changes.push({ path, type: 'changed', from: x, to: y });
      return;
    }
    if (Array.isArray(x) || Array.isArray(y)) {
      if (JSON.stringify(x) !== JSON.stringify(y)) changes.push({ path, type: 'changed', from: x, to: y });
      return;
    }
    const xa = x as Record<string, unknown>;
    const ya = y as Record<string, unknown>;
    const keys = new Set([...Object.keys(xa), ...Object.keys(ya)]);
    for (const k of keys) {
      if (changes.length >= cap) return;
      const pk = path ? `${path}.${k}` : k;
      if (!(k in xa)) changes.push({ path: pk, type: 'added', to: ya[k] });
      else if (!(k in ya)) changes.push({ path: pk, type: 'removed', from: xa[k] });
      else walk(xa[k], ya[k], pk);
    }
  };
  walk(a, b, '');
  return changes;
}
