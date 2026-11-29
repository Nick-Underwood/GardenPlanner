import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { gardens, gardenCells, lawnZones } from '../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { resolveRequestUserId } from '../lib/auth-context.js';
import { requireString, asInt, parsePagination, stripImmutableFields } from '../lib/validate.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parseRouteId } from '../lib/validate-route.js';
import { auditMutation } from '../lib/logger.js';

const SQLITE_VARIABLE_HEADROOM = 900;
const GARDEN_CELL_INSERT_COLUMNS = 4;
const CELL_INSERT_BATCH_SIZE = Math.max(1, Math.floor(SQLITE_VARIABLE_HEADROOM / GARDEN_CELL_INSERT_COLUMNS));

type GardenCellInsert = {
  gardenId: number;
  userId: number;
  row: number;
  col: number;
};

function insertGardenCellsInChunks(tx: any, cells: GardenCellInsert[]) {
  for (let index = 0; index < cells.length; index += CELL_INSERT_BATCH_SIZE) {
    const batch = cells.slice(index, index + CELL_INSERT_BATCH_SIZE);
    tx.insert(gardenCells).values(batch as any).run();
  }
}

const gardensRoutes: FastifyPluginAsync = async (fastify) => {
  const ensureOwnedGarden = async (gardenId: number, userId: number) => {
    const owned = await db.select({ id: gardens.id }).from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    return Boolean(owned[0]);
  };

  // ── Gardens CRUD ──────────────────────────────────────────────────────────

  fastify.get('/gardens', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as Record<string, string>;
    const page = parsePagination(query);
    if (!page) return reply.status(400).send({ error: 'limit must be 1–500 and offset must be ≥ 0' });
    const all = await db.select().from(gardens).where(eq(gardens.userId, userId));
    const total = all.length;
    const data = all.slice(page.offset, page.offset + page.limit);
    return { total, limit: page.limit, offset: page.offset, data };
  });

  fastify.get('/gardens/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const result = await db.select().from(gardens)
      .where(and(eq(gardens.id, parseInt(id)), eq(gardens.userId, userId)));
    if (!result[0]) return notFound(reply, 'Garden not found');
    return result[0];
  });

  fastify.post('/gardens', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as Record<string, unknown>;

    const name = requireString(body.name, 180);
    if (!name) return badRequest(reply, 'name is required and must be ≤ 180 characters');

    const gridRows = body.gridRows !== undefined ? asInt(body.gridRows) : null;
    const gridCols = body.gridCols !== undefined ? asInt(body.gridCols) : null;
    if (body.gridRows !== undefined && (gridRows === null || gridRows < 1 || gridRows > 200)) {
      return badRequest(reply, 'gridRows must be an integer between 1 and 200');
    }
    if (body.gridCols !== undefined && (gridCols === null || gridCols < 1 || gridCols > 200)) {
      return badRequest(reply, 'gridCols must be an integer between 1 and 200');
    }

    const garden = db.transaction((tx) => {
      const garden = tx.insert(gardens).values({
        ...(body as Partial<typeof gardens.$inferInsert>),
        name,
        userId,
      } as any).returning().get();

      const rows = garden.gridRows ?? 12;
      const cols = garden.gridCols ?? 16;
      const cellValues: GardenCellInsert[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          cellValues.push({ gardenId: garden.id, userId, row: r, col: c });
        }
      }
      if (cellValues.length > 0) {
        insertGardenCellsInChunks(tx, cellValues);
      }

      return garden;
    });

    reply.status(201);
    auditMutation(request, 'create', 'garden', garden.id, { name: garden.name });
    return garden;
  });

  fastify.patch('/gardens/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseRouteId(id);
    if (!gardenId) return badRequest(reply, 'id must be a positive integer');
    const raw = request.body as Record<string, unknown>;

    // Only allow mutable fields — strip id, userId, createdAt to prevent ownership transfer
    const MUTABLE_FIELDS = new Set([
      'name', 'locationName', 'lat', 'lng', 'boundaryGeoJson',
      'geoOriginLat', 'geoOriginLng', 'geoMetersPerCell', 'geoRotationDeg',
      'usdaZone', 'lastFrostDate', 'firstFrostDate', 'timezone',
      'gridCols', 'gridRows', 'cellSizePx', 'notes',
    ]);
    const body = Object.fromEntries(
      Object.entries(raw).filter(([k]) => MUTABLE_FIELDS.has(k)),
    ) as Partial<typeof gardens.$inferInsert>;

    const existing = await db.select().from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!existing[0]) return notFound(reply, 'Garden not found');

    const [updated] = await db.update(gardens)
      .set({ ...body, updatedAt: new Date().toISOString() })
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)))
      .returning();
    auditMutation(request, 'update', 'garden', gardenId, { fields: Object.keys(body) });
    return updated;
  });

  fastify.delete('/gardens/:id', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseRouteId(id);
    if (!gardenId) return badRequest(reply, 'id must be a positive integer');
    await db.delete(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    auditMutation(request, 'delete', 'garden', gardenId);
    reply.status(204).send();
  });

  // ── Resize grid ───────────────────────────────────────────────────────────
  fastify.post('/gardens/:id/resize', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseRouteId(id);
    if (!gardenId) return badRequest(reply, 'id must be a positive integer');
    const body = request.body as { rows: unknown; cols: unknown };
    const rows = asInt(body.rows);
    const cols = asInt(body.cols);
    if (rows === null || rows < 1 || rows > 200) return badRequest(reply, 'rows must be an integer between 1 and 200');
    if (cols === null || cols < 1 || cols > 200) return badRequest(reply, 'cols must be an integer between 1 and 200');

    const garden = await db.select().from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden[0]) return notFound(reply, 'Garden not found');

    db.transaction((tx) => {
      tx.update(gardens)
        .set({ gridRows: rows, gridCols: cols, updatedAt: new Date().toISOString() })
        .where(eq(gardens.id, gardenId))
        .run();

      tx.delete(gardenCells)
        .where(and(
          eq(gardenCells.gardenId, gardenId),
          sql`(${gardenCells.row} >= ${rows} OR ${gardenCells.col} >= ${cols})`
        ))
        .run();

      const existingCells = tx.select({ row: gardenCells.row, col: gardenCells.col })
        .from(gardenCells).where(eq(gardenCells.gardenId, gardenId)).all();
      const existingSet = new Set(existingCells.map(c => `${c.row}-${c.col}`));

      const newCells: GardenCellInsert[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!existingSet.has(`${r}-${c}`)) {
            newCells.push({ gardenId, userId, row: r, col: c });
          }
        }
      }
      if (newCells.length > 0) {
        insertGardenCellsInChunks(tx, newCells);
      }
    });

    return { ok: true, rows, cols };
  });

  // ── Cells ─────────────────────────────────────────────────────────────────

  fastify.get('/gardens/:id/cells', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseInt(id);
    const garden = await db.select({ id: gardens.id }).from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden[0]) return notFound(reply, 'Garden not found');

    const cells = await db.select().from(gardenCells)
      .where(eq(gardenCells.gardenId, gardenId));

    // Parse JSON columns
    return cells.map(cell => ({
      ...cell,
      rotationHistory: JSON.parse(cell.rotationHistoryJson ?? '[]'),
    }));
  });

  fastify.patch('/gardens/:id/cells', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    // Bulk update: array of { row, col, ...fields }
    const { id } = request.params as { id: string };
    const gardenId = parseRouteId(id);
    if (!gardenId) return badRequest(reply, 'id must be a positive integer');
    if (!(await ensureOwnedGarden(gardenId, userId))) return notFound(reply, 'Garden not found');
    const updates = request.body as Array<{ row: number; col: number; [key: string]: unknown }>;

    if (!Array.isArray(updates)) return badRequest(reply, 'body must be an array of cell updates');
    if (updates.length > 40000) return badRequest(reply, 'bulk update limit is 40 000 cells');

    const updatedAt = new Date().toISOString();

    db.transaction((tx) => {
      for (const update of updates) {
        const { row, col, rotationHistory, ...rest } = update;
        const patch: Record<string, unknown> = { ...rest, updatedAt };
        if (rotationHistory !== undefined) {
          patch.rotationHistoryJson = JSON.stringify(rotationHistory);
        }

        tx.update(gardenCells)
          .set(patch as Partial<typeof gardenCells.$inferInsert>)
          .where(and(
            eq(gardenCells.gardenId, gardenId),
            eq(gardenCells.row, row),
            eq(gardenCells.col, col)
          ))
          .run();
      }
    });

    auditMutation(request, 'bulk-update', 'garden-cell', gardenId, { count: updates.length });
    return { ok: true, updated: updates.length };
  });

  fastify.patch('/gardens/:id/cells/:row/:col', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id, row, col } = request.params as { id: string; row: string; col: string };
    const gardenId = parseRouteId(id);
    if (!gardenId) return badRequest(reply, 'id must be a positive integer');
    if (!(await ensureOwnedGarden(gardenId, userId))) return notFound(reply, 'Garden not found');
    const body = request.body as Record<string, unknown>;
    const { rotationHistory, ...rest } = body;

    const patch: Record<string, unknown> = {
      ...rest,
      updatedAt: new Date().toISOString(),
    };
    if (rotationHistory !== undefined) {
      patch.rotationHistoryJson = JSON.stringify(rotationHistory);
    }

    const [updated] = await db.update(gardenCells)
      .set(patch as Partial<typeof gardenCells.$inferInsert>)
      .where(and(
        eq(gardenCells.gardenId, gardenId),
        eq(gardenCells.row, parseInt(row)),
        eq(gardenCells.col, parseInt(col))
      ))
      .returning();

    if (!updated) return notFound(reply, 'Cell not found');
    return { ...updated, rotationHistory: JSON.parse(updated.rotationHistoryJson ?? '[]') };
  });

  // ── Season archive ────────────────────────────────────────────────────────
  fastify.post('/gardens/:id/archive-season', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseInt(id);
    const { seasonYear } = request.body as { seasonYear: string };

    const garden = await db.select({ id: gardens.id }).from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden[0]) return notFound(reply, 'Garden not found');

    const cells = await db.select().from(gardenCells)
      .where(eq(gardenCells.gardenId, gardenId));

    const toArchive = cells.filter(c => c.cropFamily);
    if (toArchive.length > 0) {
      db.transaction((tx) => {
        for (const cell of toArchive) {
          const history = JSON.parse(cell.rotationHistoryJson ?? '[]') as Array<unknown>;
          history.push({ seasonYear, cropFamily: cell.cropFamily });
          const trimmed = history.slice(-5);

          tx.update(gardenCells)
            .set({
              rotationHistoryJson: JSON.stringify(trimmed),
              cropFamily: '',
              updatedAt: new Date().toISOString(),
            })
            .where(eq(gardenCells.id, cell.id))
            .run();
        }
      });
    }

    return { ok: true, archived: toArchive.length };
  });

  // ── Lawn zones ────────────────────────────────────────────────────────────
  fastify.get('/gardens/:id/lawn-zones', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseInt(id);

    const garden = await db.select({ id: gardens.id }).from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden[0]) return notFound(reply, 'Garden not found');

    return db.select().from(lawnZones).where(eq(lawnZones.gardenId, gardenId));
  });

  fastify.post('/gardens/:id/lawn-zones', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id } = request.params as { id: string };
    const gardenId = parseInt(id);
    const body = request.body as Partial<typeof lawnZones.$inferInsert>;

    const garden = await db.select({ id: gardens.id }).from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden[0]) return notFound(reply, 'Garden not found');

    const [created] = await db.insert(lawnZones).values({
      ...body,
      gardenId,
      userId,
    } as any).returning();

    reply.status(201);
    return created;
  });

  fastify.patch('/gardens/:id/lawn-zones/:zoneId', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id, zoneId } = request.params as { id: string; zoneId: string };
    const gardenId = parseRouteId(id);
    const zoneNumericId = parseRouteId(zoneId);
    if (!gardenId || !zoneNumericId) return badRequest(reply, 'id and zoneId must be positive integers');
    if (!(await ensureOwnedGarden(gardenId, userId))) return notFound(reply, 'Garden not found');
    const body = request.body as Partial<typeof lawnZones.$inferInsert>;

    const [updated] = await db.update(lawnZones)
      .set({ ...stripImmutableFields(body), updatedAt: new Date().toISOString() })
      .where(and(eq(lawnZones.id, zoneNumericId), eq(lawnZones.gardenId, gardenId)))
      .returning();

    if (!updated) return notFound(reply, 'Lawn zone not found');
    return updated;
  });

  fastify.delete('/gardens/:id/lawn-zones/:zoneId', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const { id, zoneId } = request.params as { id: string; zoneId: string };
    const gardenId = parseRouteId(id);
    const zoneNumericId = parseRouteId(zoneId);
    if (!gardenId || !zoneNumericId) return badRequest(reply, 'id and zoneId must be positive integers');
    if (!(await ensureOwnedGarden(gardenId, userId))) return notFound(reply, 'Garden not found');

    await db.delete(lawnZones)
      .where(and(eq(lawnZones.id, zoneNumericId), eq(lawnZones.gardenId, gardenId)));

    reply.status(204).send();
  });
};

export default gardensRoutes;
