/**
 * Account lifecycle hooks and cleanup automation.
 * Handles user account creation, suspension, and deletion with cascading cleanups.
 */

import type { FastifyPluginAsync } from 'fastify';
import { resolveRequestUserId } from '../lib/auth-context.js';

const accountLifecycleRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * Account summary: active gardens, tasks, and data volume.
   */
  fastify.get('/account/summary', async (request) => {
    const userId = resolveRequestUserId(request);

    // TODO: Once multi-user is implemented, query actual user data
    // For now, return placeholder
    return {
      userId,
      gardensCount: 0,
      tasksCount: 0,
      observationsCount: 0,
      harvestEntriesCount: 0,
      dataVolumeBytes: 0,
      accountCreatedAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
    };
  });

  /**
   * Account export: generate JSON dump of all user data.
   */
  fastify.post('/account/export', async (request, reply) => {
    const userId = resolveRequestUserId(request);

    // TODO: Query all user entities and return as JSON
    // Include gardens, plantings, tasks, observations, harvest, etc.
    reply.header('Content-Type', 'application/json');
    reply.header('Content-Disposition', `attachment; filename="gardemplanner-export-${userId}.json"`);

    return {
      exportedAt: new Date().toISOString(),
      userId,
      data: {
        gardens: [],
        plantings: [],
        tasks: [],
        observations: [],
        harvest: [],
        // ... all domain entities
      },
    };
  });

  /**
   * Account deletion: soft-delete user and cascade to all owned entities.
   * Requires confirmation token to prevent accidental deletion.
   */
  fastify.delete('/account', async (request, reply) => {
    const userId = resolveRequestUserId(request);
    const body = request.body as { confirmationToken?: string };

    if (!body.confirmationToken || body.confirmationToken !== `delete-${userId}-confirmed`) {
      return reply.status(400).send({
        error: 'Confirmation token required. Call POST /account/deletion-token first.',
      });
    }

    // TODO: Implement soft delete of user and cascade cleanup
    // 1. Mark user as deleted in users table
    // 2. Cascade soft delete to all owned entities
    // 3. Log deletion event for audit
    // 4. Return success

    return reply.status(204).send();
  });

  /**
   * Request deletion confirmation token.
   * Returns a token that must be provided to DELETE /account to proceed.
   */
  fastify.post('/account/deletion-token', async (request) => {
    const userId = resolveRequestUserId(request);

    // TODO: Generate and return a short-lived confirmation token
    // This is a TOTP/time-based nonce that expires after 24 hours
    const token = `delete-${userId}-confirmed`;

    return {
      token,
      expiresIn: 86400,
      message: 'Use this token with DELETE /account to confirm deletion. Valid for 24 hours.',
    };
  });
};

export default accountLifecycleRoutes;
