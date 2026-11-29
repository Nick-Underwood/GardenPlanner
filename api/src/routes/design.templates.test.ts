import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let sqliteAvailable = false;
try {
  const Database = require('better-sqlite3');
  const d = new Database(':memory:');
  d.prepare('SELECT 1').get();
  d.close();
  sqliteAvailable = true;
} catch {
  // Native sqlite bindings unavailable in this environment.
}

const maybeDescribe = sqliteAvailable ? describe : describe.skip;

let app: import('fastify').FastifyInstance | null = null;

maybeDescribe('design templates and background metadata', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    app = null;
  });

  it('lists templates and applies a template to a garden design', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Template Garden ${Date.now()}`, gridRows: 12, gridCols: 16 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const listRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/templates`,
    });
    expect(listRes.statusCode).toBe(200);
    const listPayload = listRes.json() as { templates: Array<{ key: string; name: string }> };
    expect(listPayload.templates.length).toBeGreaterThan(0);
    expect(listPayload.templates.some((t) => t.key === 'kitchen-beds')).toBe(true);

    const applyRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/templates/kitchen-beds/apply`,
      payload: { replaceExisting: true },
    });
    expect(applyRes.statusCode).toBe(200);
    const applyPayload = applyRes.json() as { appliedTemplateKey: string; layers: unknown[]; entities: unknown[] };
    expect(applyPayload.appliedTemplateKey).toBe('kitchen-beds');
    expect(applyPayload.layers.length).toBeGreaterThan(0);
    expect(applyPayload.entities.length).toBeGreaterThan(0);
  });

  it('updates background metadata for a design layer', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Background Garden ${Date.now()}`, gridRows: 10, gridCols: 10 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const designRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design`,
    });
    expect(designRes.statusCode).toBe(200);

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: {
        name: 'Background Layer',
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
      },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    const updateRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers/${layerId}/background`,
      payload: {
        backgroundImageUrl: 'data:image/png;base64,abc123',
        backgroundOpacity: 0.55,
        backgroundOffsetX: 12,
        backgroundOffsetY: 16,
        backgroundScaleX: 1.25,
        backgroundScaleY: 0.95,
      },
    });
    expect(updateRes.statusCode).toBe(200);

    const updated = updateRes.json() as {
      backgroundImageUrl: string;
      backgroundOpacity: number;
      backgroundOffsetX: number;
      backgroundOffsetY: number;
      backgroundScaleX: number;
      backgroundScaleY: number;
    };

    expect(updated.backgroundImageUrl).toContain('data:image/png');
    expect(updated.backgroundOpacity).toBe(0.55);
    expect(updated.backgroundOffsetX).toBe(12);
    expect(updated.backgroundOffsetY).toBe(16);
    expect(updated.backgroundScaleX).toBe(1.25);
    expect(updated.backgroundScaleY).toBe(0.95);
  });

  it('persists background rotation and 404s for unknown or foreign layers', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Background 404 Garden ${Date.now()}`, gridRows: 10, gridCols: 10 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: { name: 'Rotation Layer', layerIndex: 0, isVisible: true, isLocked: false },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    // Rotation-only patch persists without clobbering other fields.
    const rotateRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers/${layerId}/background`,
      payload: { backgroundRotationDeg: -32.5 },
    });
    expect(rotateRes.statusCode).toBe(200);
    expect((rotateRes.json() as { backgroundRotationDeg: number }).backgroundRotationDeg).toBe(-32.5);

    // Unknown layer id -> 404.
    const missingRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers/99999999/background`,
      payload: { backgroundOpacity: 0.5 },
    });
    expect(missingRes.statusCode).toBe(404);

    // Layer belonging to a DIFFERENT garden -> 404 (ownership check).
    const otherGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Other Garden ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    expect(otherGarden.statusCode).toBe(201);
    const otherGardenId = otherGarden.json().id as number;

    const foreignRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${otherGardenId}/design/layers/${layerId}/background`,
      payload: { backgroundOpacity: 0.5 },
    });
    expect(foreignRes.statusCode).toBe(404);
  });

  it('returns design validation findings for out-of-bounds and unlabeled entities', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Validate Garden ${Date.now()}`, gridRows: 8, gridCols: 8 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: {
        name: 'Validation Layer',
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
      },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    const entityRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/entities`,
      payload: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: '',
        geometry: {
          points: [
            { x: 10, y: 10 },
            { x: 9999, y: 10 },
            { x: 9999, y: 120 },
            { x: 10, y: 120 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(entityRes.statusCode).toBe(200);

    const validateRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/validate`,
    });
    expect(validateRes.statusCode).toBe(200);

    const payload = validateRes.json() as {
      summary: { totalFindings: number; high: number; medium: number; low: number };
      findings: Array<{ id: string; severity: 'high' | 'medium' | 'low'; title: string }>;
    };

    expect(payload.summary.totalFindings).toBeGreaterThan(0);
    expect(payload.summary.high).toBeGreaterThan(0);
    expect(payload.findings.some((f) => f.id.startsWith('out-of-bounds-'))).toBe(true);
    expect(payload.findings.some((f) => f.id.startsWith('missing-label-'))).toBe(true);
  });

  it('returns estimate summary and honors costPerCell query', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Estimate Garden ${Date.now()}`, gridRows: 10, gridCols: 10 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: {
        name: 'Estimate Layer',
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
      },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    const circleEntityRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/entities`,
      payload: {
        designLayerId: layerId,
        entityType: 'circle',
        label: 'Compost Ring',
        geometry: { x: 80, y: 80, radius: 24 },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {},
      },
    });
    expect(circleEntityRes.statusCode).toBe(200);

    const estimateRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/gardens/${gardenId}/design/estimate?costPerCell=4.25`,
    });
    expect(estimateRes.statusCode).toBe(200);

    const estimatePayload = estimateRes.json() as {
      summary: {
        entityCount: number;
        totalAreaCells: number;
        totalPerimeterCells: number;
        estimatedCost: number;
        costPerCell: number;
      };
      estimates: Array<{ entityId: number; areaCells: number; estimatedCost: number }>;
    };

    expect(estimatePayload.summary.entityCount).toBeGreaterThan(0);
    expect(estimatePayload.summary.totalAreaCells).toBeGreaterThan(0);
    expect(estimatePayload.summary.totalPerimeterCells).toBeGreaterThan(0);
    expect(estimatePayload.summary.costPerCell).toBe(4.25);
    expect(estimatePayload.summary.estimatedCost).toBeGreaterThan(0);
    expect(estimatePayload.estimates.length).toBeGreaterThan(0);
  });

  it('enforces spatial scope property contracts for design entities', async () => {
    const createdGarden = await app!.inject({
      method: 'POST',
      url: '/api/v1/gardens',
      payload: { name: `Spatial Contract Garden ${Date.now()}`, gridRows: 12, gridCols: 12 },
    });
    expect(createdGarden.statusCode).toBe(201);
    const gardenId = createdGarden.json().id as number;

    const layerRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/layers`,
      payload: {
        name: 'Spatial Contract Layer',
        layerIndex: 0,
        isVisible: true,
        isLocked: false,
      },
    });
    expect(layerRes.statusCode).toBe(200);
    const layerId = layerRes.json().id as number;

    const invalidParcelScopeRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/entities`,
      payload: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: 'Missing Parcel Id',
        geometry: {
          points: [
            { x: 20, y: 20 },
            { x: 80, y: 20 },
            { x: 80, y: 80 },
            { x: 20, y: 80 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {
          spatialScopeType: 'parcel',
          spatialScopeName: 'Back Parcel',
        },
      },
    });

    expect(invalidParcelScopeRes.statusCode).toBe(400);
    expect((invalidParcelScopeRes.json() as { error: string }).error).toContain('parcelId is required');

    const validZoneScopeRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/gardens/${gardenId}/design/entities`,
      payload: {
        designLayerId: layerId,
        entityType: 'polygon',
        label: 'Valid Zone Scope',
        geometry: {
          points: [
            { x: 30, y: 30 },
            { x: 90, y: 30 },
            { x: 90, y: 90 },
            { x: 30, y: 90 },
          ],
        },
        style: { fill: '#88aa66', stroke: '#557744', opacity: 0.7 },
        properties: {
          spatialScopeType: 'zone',
          spatialScopeName: 'South Zone',
          zoneId: 21,
          parcelId: 9,
        },
      },
    });

    expect(validZoneScopeRes.statusCode).toBe(200);
    const validZoneEntity = validZoneScopeRes.json() as { properties: Record<string, unknown> };
    expect(validZoneEntity.properties.spatialScopeType).toBe('zone');
    expect(validZoneEntity.properties.zoneId).toBe(21);
    expect(validZoneEntity.properties.parcelId).toBe(9);
  });
});
