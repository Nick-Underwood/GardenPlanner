/**
 * buildApp — creates and configures the Fastify application without listening.
 * Used by server.ts (which calls listen()) and by tests (which use inject()).
 */
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import swagger from '@fastify/swagger';
import rateLimit from '@fastify/rate-limit';
import swaggerUi from '@fastify/swagger-ui';
import authPlugin from './middleware/auth.js';
import { registry, httpRequestsTotal, httpRequestDuration } from './lib/metrics.js';

import { sql } from 'drizzle-orm';
import { db } from './db/index.js';
import gardensRoutes from './routes/gardens.js';
import homesteadsRoutes from './routes/homesteads.js';
import parcelsRoutes from './routes/parcels.js';
import zonesRoutes from './routes/zones.js';
import plantsRoutes from './routes/plants.js';
import plantingsRoutes from './routes/plantings.js';
import tasksRoutes from './routes/tasks.js';
import harvestRoutes from './routes/harvest.js';
import observationsRoutes from './routes/observations.js';
import irrigationRoutes from './routes/irrigation.js';
import successionRoutes from './routes/succession.js';
import careRoutes from './routes/care.js';
import guidesRoutes from './routes/guides.js';
import seedRoutes from './routes/seeds.js';
import varietiesRoutes from './routes/varieties.js';
// Homestead expansion modules. Equipment re-enabled for Epic #84 / H3 cross-module
// linkage (ADR-0004 explicitly permits spatial-aware asset + maintenance linkage;
// the spatial-migration foundation H1 is complete, which lifts the freeze for this
// linkage work). livestock / beekeeping / preservation remain archived per
// FEATURE_FREEZE.md (soft-delete) and DB schema is preserved.
// import livestockRoutes from './routes/livestock.js';
// import beekeepingRoutes from './routes/beekeeping.js';
// import preservationRoutes from './routes/preservation.js';
// ARCHIVED per FEATURE_FREEZE.md soft-delete (schema kept):
// import equipmentRoutes from './routes/equipment.js';
import featureFlagsRoutes from './routes/feature-flags.js';
import weatherRoutes from './routes/weather.js';
import recommendationsRoutes from './routes/recommendations.js';
import insightsRoutes from './routes/insights.js';
// ARCHIVED per FEATURE_FREEZE.md (Phase 4 commercial/multi-user, premature):
// entitlements, account-lifecycle, telemetry. Route files are kept on disk
// (soft-delete) and DB schema is preserved; re-register here to restore.
// import entitlementsRoutes from './routes/entitlements.js';
// import accountLifecycleRoutes from './routes/account-lifecycle.js';
// import telemetryRoutes from './routes/telemetry.js';
import designRoutes from './routes/design.js';
import dripRoutes from './routes/drip.js';
import haRoutes from './routes/homeassistant.js';
import haSettingsRoutes from './routes/homeassistant-settings.js';
import haWebhookRoutes from './routes/ha-webhook.js';

const APP_VERSION = process.env.APP_VERSION ?? '2026.4';

export async function buildApp(opts: { logger?: boolean | object } = {}): Promise<FastifyInstance> {
  // Resolve a pretty-print transport for dev logs, but only if the module is
  // actually installed. In a production-built image devDependencies are pruned,
  // so `pino-pretty` may be absent — failing to resolve it would crash startup.
  // Fall back to the default JSON logger in that case.
  let prettyTransport: { target: string; options: { colorize: boolean } } | undefined;
  if (process.env.NODE_ENV !== 'production') {
    try {
      require.resolve('pino-pretty');
      prettyTransport = { target: 'pino-pretty', options: { colorize: true } };
    } catch {
      prettyTransport = undefined;
    }
  }

  const fastify = Fastify({
    logger: opts.logger ?? {
      level: process.env.LOG_LEVEL ?? 'info',
      transport: prettyTransport,
    },
  });

  // Tolerate empty bodies on methods that may omit a payload (e.g. DELETE with
  // Content-Type: application/json but no body). Without this, Fastify returns
  // FST_ERR_CTP_EMPTY_JSON_BODY (400) for valid bodies-less deletes.
  // We also stash the raw string on the request for HMAC verification of
  // inbound webhooks (e.g. Home Assistant signed deliveries).
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as unknown as { rawBody?: string }).rawBody = body as string;
    if (body === '' || body == null) return done(null, {});
    try {
      done(null, JSON.parse(body as string));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  await fastify.register(cors, {
    origin: process.env.CORS_ORIGIN ?? '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: [],
      },
    },
  });

  // Rate limiting. Configurable via RATE_LIMIT_MAX so local dev / E2E can
  // disable it (set to 0) — the long-lived API process otherwise accumulates
  // hits across repeated test runs and trips 429 on a later burst. Production
  // deployments should leave it at the default (or set their own value).
  const rateLimitMax = Number(process.env.RATE_LIMIT_MAX ?? 100);
  if (rateLimitMax > 0) {
    await fastify.register(rateLimit, {
      max: rateLimitMax,
      timeWindow: '1 minute',
    });
  }

  await fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Homestead Garden Planner API',
        description: 'Operational API for planning, tasks, care schedules, guides, and homestead modules.',
        version: APP_VERSION,
      },
      servers: [{ url: '/api/v1', description: 'Primary API base path' }],
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: '/api/docs',
    uiConfig: { docExpansion: 'list', deepLinking: false },
  });

  fastify.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    (request as any)._metricsStart = process.hrtime.bigint();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    request.log.info(
      { requestId: request.id, statusCode: reply.statusCode },
      'Request completed'
    );
    const startNs = (request as any)._metricsStart as bigint | undefined;
    const durationSeconds = startNs ? Number(process.hrtime.bigint() - startNs) / 1e9 : 0;
    const route = (request.routeOptions?.url ?? request.url).replace(/\/\d+/g, '/:id');
    const labels = { method: request.method, route, status: String(reply.statusCode) };
    httpRequestsTotal.inc(labels);
    httpRequestDuration.observe(labels, durationSeconds);
  });

  fastify.setErrorHandler((error: FastifyError, request, reply) => {
    const statusCode = (error.statusCode != null && error.statusCode >= 400) ? error.statusCode : 500;
    request.log.error({ err: error }, 'Request failed');
    reply.code(statusCode).send({
      error: error.message || 'Internal Server Error',
      code: error.code ?? 'INTERNAL_ERROR',
      statusCode,
    });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: `Route not found: ${request.method} ${request.url}`,
      code: 'NOT_FOUND',
      statusCode: 404,
    });
  });

  await fastify.register(authPlugin);

  fastify.get('/health', { config: { rateLimit: false } }, async (_request, reply) => {
    // Verify database is reachable before reporting healthy
    try {
      db.run(sql`SELECT 1`);
    } catch (err) {
      fastify.log.error({ err }, 'Health check: database unreachable');
      return reply.status(503).send({ status: 'unhealthy', version: APP_VERSION, reason: 'database unreachable' });
    }
    return { status: 'ok', version: APP_VERSION };
  });

  fastify.get('/metrics', { config: { rateLimit: false } }, async (_request, reply) => {
    const metrics = await registry.metrics();
    reply.header('Content-Type', registry.contentType);
    return reply.send(metrics);
  });
  fastify.get('/api/openapi.json', { config: { rateLimit: false } }, async () => fastify.swagger());

  await fastify.register(gardensRoutes, { prefix: '/api/v1' });
  await fastify.register(homesteadsRoutes, { prefix: '/api/v1' });
  await fastify.register(parcelsRoutes, { prefix: '/api/v1' });
  await fastify.register(zonesRoutes, { prefix: '/api/v1' });
  await fastify.register(plantsRoutes, { prefix: '/api/v1' });
  await fastify.register(plantingsRoutes, { prefix: '/api/v1' });
  await fastify.register(tasksRoutes, { prefix: '/api/v1' });
  await fastify.register(harvestRoutes, { prefix: '/api/v1' });
  await fastify.register(observationsRoutes, { prefix: '/api/v1' });
  await fastify.register(irrigationRoutes, { prefix: '/api/v1' });
  await fastify.register(successionRoutes, { prefix: '/api/v1' });
  await fastify.register(careRoutes, { prefix: '/api/v1' });
  await fastify.register(guidesRoutes, { prefix: '/api/v1' });
  await fastify.register(seedRoutes, { prefix: '/api/v1' });
  await fastify.register(varietiesRoutes, { prefix: '/api/v1' });
  // ARCHIVED per FEATURE_FREEZE.md soft-delete — equipment, livestock, beekeeping,
  // preservation deregistered (schema & route files kept; re-register to restore).
  // await fastify.register(equipmentRoutes, { prefix: '/api/v1' });
  // await fastify.register(livestockRoutes, { prefix: '/api/v1' });
  // await fastify.register(beekeepingRoutes, { prefix: '/api/v1' });
  // await fastify.register(preservationRoutes, { prefix: '/api/v1' });
  await fastify.register(featureFlagsRoutes, { prefix: '/api/v1' });
  await fastify.register(weatherRoutes, { prefix: '/api/v1' });
  await fastify.register(recommendationsRoutes, { prefix: '/api/v1' });
  await fastify.register(insightsRoutes, { prefix: '/api/v1' });
  // ARCHIVED per FEATURE_FREEZE.md — soft-deleted, do not register:
  // await fastify.register(entitlementsRoutes, { prefix: '/api/v1' });
  // await fastify.register(accountLifecycleRoutes, { prefix: '/api/v1' });
  // await fastify.register(telemetryRoutes, { prefix: '/api/v1' });
  await fastify.register(designRoutes, { prefix: '/api/v1' });
  await fastify.register(dripRoutes, { prefix: '/api/v1' });
  await fastify.register(haRoutes, { prefix: '/api/v1' });
  await fastify.register(haSettingsRoutes, { prefix: '/api/v1' });
  await fastify.register(haWebhookRoutes, { prefix: '/api/v1' });

  return fastify;
}
