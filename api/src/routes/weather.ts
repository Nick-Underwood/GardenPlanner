import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { gardens } from '../db/schema.js';
import { resolveRequestUserId } from '../lib/auth-context.js';

function asInt(input: unknown) {
  const n = Number(input);
  return Number.isInteger(n) ? n : null;
}

const weatherRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/weather/forecast', {
    schema: {
      tags: ['planning'],
      summary: 'Get normalized 7-day weather forecast for a garden',
      querystring: {
        type: 'object',
        required: ['gardenId'],
        properties: {
          gardenId: { type: 'integer' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            source: { type: 'string' },
            daily: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  minTempC: { type: 'number' },
                  maxTempC: { type: 'number' },
                  precipitationMm: { type: 'number' },
                  frostRisk: { type: 'string' },
                },
              },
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
    if (!gardenId) { reply.code(400).send({ error: 'gardenId must be an integer' }); return; }

    const [garden] = await db.select().from(gardens)
      .where(and(eq(gardens.id, gardenId), eq(gardens.userId, userId)));
    if (!garden) { reply.code(404).send({ error: 'Garden not found' }); return; }
    if (garden.lat === null || garden.lng === null) {
      return { source: 'fallback', daily: [] };
    }

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(garden.lat));
    url.searchParams.set('longitude', String(garden.lng));
    url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum');
    url.searchParams.set('forecast_days', '7');
    url.searchParams.set('timezone', 'auto');

    try {
      const result = await fetch(url.toString());
      if (!result.ok) return { source: 'fallback', daily: [] };
      const payload = await result.json() as {
        daily?: {
          time?: string[];
          temperature_2m_min?: number[];
          temperature_2m_max?: number[];
          precipitation_sum?: number[];
        };
      };

      const dates = payload.daily?.time ?? [];
      const mins = payload.daily?.temperature_2m_min ?? [];
      const maxes = payload.daily?.temperature_2m_max ?? [];
      const rain = payload.daily?.precipitation_sum ?? [];

      const daily = dates.map((date, i) => {
        const minTempC = Number(mins[i] ?? 0);
        return {
          date,
          minTempC,
          maxTempC: Number(maxes[i] ?? 0),
          precipitationMm: Number(rain[i] ?? 0),
          frostRisk: minTempC <= 0 ? 'high' : minTempC <= 2 ? 'watch' : 'none',
        };
      });

      return { source: 'open-meteo', daily };
    } catch {
      return { source: 'fallback', daily: [] };
    }
  });
};

export default weatherRoutes;
