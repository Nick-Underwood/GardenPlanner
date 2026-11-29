import type { FastifyPluginAsync } from 'fastify';
import { getFeatureFlags } from '../services/featureFlags.js';

const featureFlagsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/feature-flags', {
    schema: {
      tags: ['system'],
      summary: 'List enabled feature flags',
      response: {
        200: {
          type: 'object',
          additionalProperties: { type: 'boolean' },
        },
      },
    },
  }, async () => {
    return getFeatureFlags();
  });
};

export default featureFlagsRoutes;
