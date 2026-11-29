import { asInt } from './validate.js';

/**
 * Parse a path/route id and ensure it is a positive integer.
 */
export function parseRouteId(input: unknown): number | undefined {
  const id = asInt(input);
  if (id === null || id <= 0) return undefined;
  return id;
}
