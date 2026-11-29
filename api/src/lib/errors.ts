/**
 * Normalised API error helpers.
 *
 * Fastify's setErrorHandler in app.ts already normalises thrown errors to
 *   { error, code, statusCode }
 * These helpers produce the same envelope for inline reply.send() calls so that
 * every error response across the API has a consistent shape.
 */
import type { FastifyReply } from 'fastify';

export interface ApiError {
  error: string;
  code: string;
  statusCode: number;
}

export function notFound(reply: FastifyReply, message = 'Not found'): ReturnType<FastifyReply['send']> {
  return reply.status(404).send({
    error: message,
    code: 'NOT_FOUND',
    statusCode: 404,
  } satisfies ApiError);
}

export function badRequest(reply: FastifyReply, message: string, code = 'BAD_REQUEST'): ReturnType<FastifyReply['send']> {
  return reply.status(400).send({
    error: message,
    code,
    statusCode: 400,
  } satisfies ApiError);
}

export function forbidden(reply: FastifyReply, message = 'Forbidden'): ReturnType<FastifyReply['send']> {
  return reply.status(403).send({
    error: message,
    code: 'FORBIDDEN',
    statusCode: 403,
  } satisfies ApiError);
}

export function unauthorized(reply: FastifyReply, message = 'Unauthorized'): ReturnType<FastifyReply['send']> {
  return reply.status(401).send({
    error: message,
    code: 'UNAUTHORIZED',
    statusCode: 401,
  } satisfies ApiError);
}
