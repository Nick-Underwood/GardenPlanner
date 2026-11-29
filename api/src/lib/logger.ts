import type { FastifyRequest } from 'fastify';

export type AuditAction = 'create' | 'update' | 'delete' | 'bulk-update' | 'ingest' | 'rollout';

export function auditMutation(
  request: FastifyRequest,
  action: AuditAction,
  resource: string,
  resourceId: number | string | null,
  details?: Record<string, unknown>
): void {
  request.log.info(
    {
      event: 'audit.mutation',
      requestId: request.id,
      userId: request.user?.id ?? null,
      action,
      resource,
      resourceId,
      details: details ?? {},
    },
    'Mutation audit event'
  );
}
