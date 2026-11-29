import type { DesignValidationFinding } from './types';

/** Which severities are visible in the design-analysis findings list. */
export interface SeverityFilter {
  high: boolean;
  medium: boolean;
  low: boolean;
}

/**
 * Filter validation findings by the panel's severity toggles.
 * Behavior mirrors the original inline +page.svelte logic:
 * 'high' → filter.high, 'medium' → filter.medium, anything else
 * (including 'low' and unknown future severities) → filter.low.
 */
export function filterFindings(
  findings: DesignValidationFinding[] | null | undefined,
  filter: SeverityFilter
): DesignValidationFinding[] {
  return (findings ?? []).filter((item) => {
    if (item.severity === 'high') return filter.high;
    if (item.severity === 'medium') return filter.medium;
    return filter.low;
  });
}

/** Count findings per severity bucket (unknown severities count as low). */
export function countFindings(
  findings: DesignValidationFinding[] | null | undefined
): { total: number; high: number; medium: number; low: number } {
  const list = findings ?? [];
  let high = 0;
  let medium = 0;
  let low = 0;
  for (const item of list) {
    if (item.severity === 'high') high++;
    else if (item.severity === 'medium') medium++;
    else low++;
  }
  return { total: list.length, high, medium, low };
}
