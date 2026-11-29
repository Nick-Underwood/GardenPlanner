import type { FastifyRequest, FastifyReply, FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';
import { timingSafeEqual } from 'crypto';

function resolveHeaderUserId(request: FastifyRequest): number {
  const raw = request.headers['x-user-id'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = value ? Number.parseInt(value, 10) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  const apiKey = process.env.API_KEY;

  fastify.decorateRequest('user', undefined);

  // If API_KEY is not set, auth is disabled (suitable for LAN-only / VPN deployment)
  if (!apiKey) {
    fastify.log.warn('API_KEY is not set — authentication is disabled. Set API_KEY in .env for security.');
    fastify.addHook('preHandler', async (request: FastifyRequest) => {
      request.user = { id: resolveHeaderUserId(request), authMode: 'disabled' };
    });
    return;
  }

  fastify.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    // Health check is always public
    if (request.url === '/health') return;

    const auth = request.headers['authorization'];
    if (!auth || !auth.startsWith('Bearer ')) {
      reply.status(401).send({ error: 'Missing Authorization header. Provide: Bearer <API_KEY>' });
      return;
    }

    const provided = auth.slice(7);
    try {
      const providedBuf = Buffer.from(provided);
      const expectedBuf = Buffer.from(apiKey);
      if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
        reply.status(403).send({ error: 'Invalid API key.' });
        return;
      }
    } catch {
      reply.status(403).send({ error: 'Invalid API key.' });
      return;
    }

    request.user = { id: resolveHeaderUserId(request), authMode: 'api-key' };
  });
};

export default fp(authPlugin, { name: 'auth' });
