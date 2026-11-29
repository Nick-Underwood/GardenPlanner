import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { gardens, plantTemplates } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { sendToHa, resolveHaConfig, publishHaEntity, type HaSendInput, type HaEntityState } from '../lib/haClient.js';
import { badRequest } from '../lib/errors.js';
import { resolveRequestUserId } from '../lib/auth-context.js';

const haRoutes: FastifyPluginAsync = async (fastify) => {
  // ── HA outbound webhook dispatcher (#93) ──────────────────────────────────

  // Generic outbound dispatch. Mirrors the Homebox integration style: config
  // comes from env (HA_BASE_URL / HA_TOKEN / HA_WEBHOOK_SECRET) or body override.
  // POST /api/v1/integrations/home-assistant/send
  // Body: { baseUrl?, token?, webhookSecret?, entityId?, service?, domain?,
  //         serviceData?, webhookPath?, payload? }
  fastify.post('/integrations/home-assistant/send', async (request, reply) => {
    const body = request.body as Record<string, unknown> | undefined;
    const input: HaSendInput = {
      entityId: body?.entityId as string | undefined,
      service: body?.service as string | undefined,
      domain: body?.domain as string | undefined,
      serviceData: (body?.serviceData as Record<string, unknown>) ?? undefined,
      webhookPath: body?.webhookPath as string | undefined,
      payload: (body?.payload as Record<string, unknown>) ?? undefined,
    };

    const overrides = {
      baseUrl: body?.baseUrl as string | undefined,
      token: body?.token as string | undefined,
      webhookSecret: body?.webhookSecret as string | undefined,
    };

    const result = await sendToHa(input, overrides);
    if (!result.ok) {
      const status = result.error?.includes('not configured') ? 400 : 502;
      return reply.status(status).send({ ok: false, error: result.error, url: result.url, statusCode: status });
    }
    return reply.send({ ok: true, status: result.status, url: result.url });
  });

  // Reachability + auth probe.
  // POST /api/v1/integrations/home-assistant/test
  // Body: { baseUrl?, token? }
  fastify.post('/integrations/home-assistant/test', async (request, reply) => {
    const body = request.body as Record<string, unknown> | undefined;
    const baseUrlRaw = (body?.baseUrl as string | undefined) ?? process.env.HA_BASE_URL;
    const token = (body?.token as string | undefined) ?? process.env.HA_TOKEN;

    if (!baseUrlRaw) {
      return badRequest(reply, 'Missing Home Assistant config. Provide baseUrl in body or set HA_BASE_URL.');
    }
    const baseUrl = baseUrlRaw.replace(/\/+$/, '');

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${baseUrl}/api/`, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);
      return reply.send({
        ok: res.ok,
        reachable: true,
        status: res.status,
        baseUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown HA probe error';
      return reply.status(502).send({ ok: false, reachable: false, error: message, baseUrl });
    }
  });

  // Config summary (no secrets returned).
  // GET /api/v1/integrations/home-assistant/config
  fastify.get('/integrations/home-assistant/config', async () => {
    const config = resolveHaConfig();
    return {
      configured: Boolean(config),
      baseUrl: config?.baseUrl ?? null,
      hasToken: Boolean(config?.token),
      signed: Boolean(config?.webhookSecret),
    };
  });

  // ── Entity sync (#99): publish GP gardens + plants as HA entities ────────
  // POST /api/v1/integrations/home-assistant/sync-entities
  // Pulls the user's gardens and plants and pushes each as a namespaced
  // `gardenplanner.*` sensor into HA via the REST states API. Fire-and-forget
  // per entity: one failure doesn't abort the batch; results are audited.
  fastify.post('/integrations/home-assistant/sync-entities', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    if (!userId) {
      return reply.status(401).send({ ok: false, error: 'Authentication required' });
    }
    const userGardens = await db.select().from(gardens).where(eq(gardens.userId, userId));
    const userPlants = await db.select().from(plantTemplates).where(eq(plantTemplates.userId, userId));

    const entities: HaEntityState[] = [
      ...userGardens.map((gt) => ({
        entityId: `sensor.gardenplanner_garden_${gt.id}`,
        state: gt.name,
        attributes: { garden_id: gt.id, friendly_name: `GP Garden: ${gt.name}`, grid_cols: gt.gridCols, grid_rows: gt.gridRows },
      })),
      ...userPlants.map((pt) => ({
        entityId: `sensor.gardenplanner_plant_${pt.id}`,
        state: pt.name,
        attributes: { plant_id: pt.id, friendly_name: `GP Plant: ${pt.name}`, category: pt.category, slug: pt.slug },
      })),
    ];

    let published = 0;
    let failed = 0;
    const failures: string[] = [];
    for (const e of entities) {
      const res = await publishHaEntity(e);
      if (res.ok) published++;
      else { failed++; failures.push(`${e.entityId}: ${res.error}`); }
    }

    return reply.send({
      ok: failed === 0,
      total: entities.length,
      published,
      failed,
      failures: failures.slice(0, 10),
    });
  });
};

export default haRoutes;
