/**
 * Shared validation helpers for plant routes.
 * Kept as pure functions for easy unit testing (no DB dependency).
 */

/** Returns an error string if the URL is invalid, or null if OK. */
export function validateUrl(value: unknown): string | null {
  if (!value || value === '') return null;
  try {
    const u = new URL(value as string);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'sourceUrl must use http or https';
    return null;
  } catch {
    return 'sourceUrl must be a valid URL';
  }
}

/**
 * Normalises a date value to YYYY-MM-DD.
 * Returns undefined if the value is empty or not parseable.
 */
export function normalizeDate(value: unknown): string | undefined {
  if (!value || value === '') return undefined;
  const d = new Date(value as string);
  if (isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}
