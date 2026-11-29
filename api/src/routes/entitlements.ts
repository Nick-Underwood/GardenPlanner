import type { FastifyPluginAsync } from 'fastify';
import { resolveRequestUserId } from '../lib/auth-context.js';

export interface EntitlementPlan {
  id: number;
  tier: 'free' | 'pro' | 'enterprise';
  features: string[];
  expiresAt: string | null;
}

export interface EntitlementContext {
  userId: number;
  orgId: number | null;
  tier: 'free' | 'pro' | 'enterprise';
  features: Set<string>;
  isExpired: boolean;
}

/**
 * Resolve entitlements for a user/org.
 * Returns free tier if no explicit plan exists.
 */
export async function resolveEntitlements(userId: number, orgId: number | null): Promise<EntitlementContext> {
  // TODO: query entitlement_plans table once schema is available
  // For now, return default free tier
  return {
    userId,
    orgId: orgId ?? null,
    tier: 'free',
    features: new Set(['core.gardens', 'core.tasks', 'core.observations']),
    isExpired: false,
  };
}

/**
 * Check if user has access to a premium feature.
 */
export function hasFeature(entitlements: EntitlementContext, feature: string): boolean {
  return entitlements.features.has(feature);
}

const entitlementRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/account/entitlements', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as { orgId?: string };
    const orgId = query.orgId ? parseInt(query.orgId, 10) : null;

    const entitlements = await resolveEntitlements(userId, orgId);
    return {
      tier: entitlements.tier,
      features: Array.from(entitlements.features),
      isExpired: entitlements.isExpired,
    };
  });

  fastify.get('/account/entitlements/check', async (request) => {
    const userId = resolveRequestUserId(request);
    const query = request.query as { feature?: string; orgId?: string };

    if (!query.feature) {
      return { allowed: false, reason: 'feature parameter required' };
    }

    const orgId = query.orgId ? parseInt(query.orgId, 10) : null;
    const entitlements = await resolveEntitlements(userId, orgId);
    const allowed = hasFeature(entitlements, query.feature);

    return {
      feature: query.feature,
      allowed,
      tier: entitlements.tier,
      reason: !allowed ? `Feature requires tier ${entitlements.tier}` : undefined,
    };
  });
};

export default entitlementRoutes;
