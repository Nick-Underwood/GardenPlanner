import type { DesignValidationFinding } from './types';
import { filterFindings, type SeverityFilter } from './validationFindings';

/** A renderable canvas marker for one validation finding. */
export interface FindingMarker {
  id: string;
  entityId: number | null;
  severity: DesignValidationFinding['severity'];
  x: number;
  y: number;
  title: string;
  color: string;
}

/** Severity → marker color (matches the app's danger/warn/info palette). */
export const SEVERITY_COLORS: Record<'high' | 'medium' | 'low', string> = {
  high: '#e5484d',
  medium: '#f5a524',
  low: '#4c9aff',
};

export function severityColor(severity: DesignValidationFinding['severity']): string {
  return SEVERITY_COLORS[severity] ?? SEVERITY_COLORS.low;
}

/**
 * Convert validation findings into canvas overlay markers.
 * - Respects the same severity filter as the findings list panel.
 * - Drops findings without a location (they cannot be placed on the canvas).
 * - Preserves finding order (stable for keyed each-blocks).
 */
export function findingMarkers(
  findings: DesignValidationFinding[] | null | undefined,
  filter: SeverityFilter
): FindingMarker[] {
  return filterFindings(findings, filter)
    .filter((f): f is DesignValidationFinding & { location: { x: number; y: number } } => f.location != null)
    .map((f) => ({
      id: f.id,
      entityId: f.entityId,
      severity: f.severity,
      x: f.location.x,
      y: f.location.y,
      title: f.title,
      color: severityColor(f.severity),
    }));
}
