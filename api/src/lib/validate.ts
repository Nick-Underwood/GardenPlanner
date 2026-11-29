/**
 * Shared lightweight validation utilities for route request bodies and query params.
 * These intentionally avoid external dependencies; the goal is defensive coercion
 * with explicit rejection of malformed input rather than a full schema validator.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Coerce input to an integer. Returns null if not an integer or if not provided.
 */
export function asInt(input: unknown): number | null {
  const n = Number(input);
  return Number.isInteger(n) ? n : null;
}

/**
 * Coerce input to a boolean. Returns null if indeterminate.
 */
export function asBool(input: unknown): boolean | null {
  if (input === true || input === 'true') return true;
  if (input === false || input === 'false') return false;
  return null;
}

/**
 * Coerce a date-like input to a YYYY-MM-DD string.
 * - Returns null for null/undefined/empty string (allowed-absent).
 * - Returns undefined for a non-string or a string that fails the pattern
 *   (caller should treat undefined as a validation failure).
 */
export function asDate(input: unknown): string | null | undefined {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input !== 'string') return undefined;
  return DATE_RE.test(input) ? input : undefined;
}

/**
 * Coerce input to a sanitised string within a maximum byte-length.
 * - Returns '' for null/undefined (allowed-absent).
 * - Returns undefined for a non-string or a string exceeding maxLength
 *   (caller should treat undefined as a validation failure).
 */
export function asSafeString(input: unknown, maxLength: number): string | undefined {
  if (input === null || input === undefined) return '';
  if (typeof input !== 'string') return undefined;
  const trimmed = input.trim();
  return trimmed.length <= maxLength ? trimmed : undefined;
}

/**
 * Require a non-empty string within maxLength. Returns undefined on failure.
 */
export function requireString(input: unknown, maxLength: number): string | undefined {
  const s = asSafeString(input, maxLength);
  if (!s) return undefined;          // empty string, non-string, or too-long
  return s;
}

/**
 * Require a positive integer. Returns undefined on failure.
 */
export function requireInt(input: unknown): number | undefined {
  const n = asInt(input);
  if (n === null || n <= 0) return undefined;
  return n;
}

/**
 * Coerce to a number (float). Returns undefined for non-numeric input.
 */
export function asFloat(input: unknown): number | undefined {
  if (input === null || input === undefined || input === '') return undefined;
  const n = Number(input);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Validate a string enum. Returns undefined if the value is not in the allowed set.
 */
export function asEnum<T extends string>(input: unknown, allowed: ReadonlySet<T> | Set<T>): T | undefined {
  if (typeof input !== 'string') return undefined;
  return (allowed as Set<string>).has(input) ? (input as T) : undefined;
}

// ── Task-specific helpers re-exported for backward compatibility ──────────────

export const TASK_SOURCE_TYPES = new Set(['manual', 'care', 'guide', 'calendar'] as const);
export type TaskSourceType = 'manual' | 'care' | 'guide' | 'calendar';

export function asSourceType(input: unknown): TaskSourceType | undefined {
  if (input === null || input === undefined || input === '') return 'manual';
  if (typeof input !== 'string') return undefined;
  return TASK_SOURCE_TYPES.has(input as TaskSourceType) ? (input as TaskSourceType) : undefined;
}

// ── Pagination ────────────────────────────────────────────────────────────────

const PAGINATION_MAX = 500;
const PAGINATION_DEFAULT = 100;

/**
 * Parse limit/offset from query params.
 * Returns validated { limit, offset } with sensible defaults.
 * Returns null if values are present but invalid.
 */
export function parsePagination(query: Record<string, string>): { limit: number; offset: number } | null {
  const rawLimit = query.limit;
  const rawOffset = query.offset;

  let limit = PAGINATION_DEFAULT;
  let offset = 0;

  if (rawLimit !== undefined) {
    const n = asInt(rawLimit);
    if (n === null || n < 1 || n > PAGINATION_MAX) return null;
    limit = n;
  }

  if (rawOffset !== undefined) {
    const n = asInt(rawOffset);
    if (n === null || n < 0) return null;
    offset = n;
  }

  return { limit, offset };
}

// ── Patch body sanitisation ───────────────────────────────────────────────────

const IMMUTABLE_PATCH_FIELDS = new Set([
  'id', 'userId', 'user_id', 'createdAt', 'created_at',
]);

/**
 * Strip fields that must never be overwritten via a PATCH body
 * (primary key, owner id, creation timestamp).
 * Call this before spreading body into db.update().set().
 */
export function stripImmutableFields<T extends Record<string, unknown>>(body: T): Omit<T, 'id' | 'userId' | 'user_id' | 'createdAt' | 'created_at'> {
  return Object.fromEntries(
    Object.entries(body).filter(([k]) => !IMMUTABLE_PATCH_FIELDS.has(k)),
  ) as Omit<T, 'id' | 'userId' | 'user_id' | 'createdAt' | 'created_at'>;
}
