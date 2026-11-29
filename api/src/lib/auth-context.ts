import type { FastifyRequest } from 'fastify';

export type AuthenticatedUser = {
  id: number;
  authMode: 'disabled' | 'api-key';
};

export function resolveRequestUserId(request: FastifyRequest): number {
  return request.user?.id ?? 1;
}
