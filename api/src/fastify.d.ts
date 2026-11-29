import 'fastify';
import type { AuthenticatedUser } from './lib/auth-context.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthenticatedUser;
    // Raw JSON body string, stashed by the application/json content-type
    // parser in app.ts so inbound webhooks can be HMAC-verified.
    rawBody?: string;
  }
}
