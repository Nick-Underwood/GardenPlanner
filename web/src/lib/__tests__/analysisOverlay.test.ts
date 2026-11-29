import { describe, expect, it } from 'vitest';
import { findingMarkers, severityColor, SEVERITY_COLORS } from '../analysisOverlay';
import type { DesignValidationFinding } from '../types';

function finding(
  id: string,
  severity: DesignValidationFinding['severity'],
  location: { x: number; y: number } | null,
  overrides: Partial<DesignValidationFinding> = {}
): DesignValidationFinding {
  return {
    id,
    entityId: 7,
    severity,
    title: `t-${id}`,
    detail: `d-${id}`,
    location,
    ...overrides,
  };
}

const ALL = { high: true, medium: true, low: true };

describe('severityColor', () => {
  it('maps each known severity to its palette color', () => {
    expect(severityColor('high')).toBe(SEVERITY_COLORS.high);
    expect(severityColor('medium')).toBe(SEVERITY_COLORS.medium);
    expect(severityColor('low')).toBe(SEVERITY_COLORS.low);
  });

  it('falls back to the low color for unknown severities', () => {
    expect(severityColor('weird' as DesignValidationFinding['severity'])).toBe(SEVERITY_COLORS.low);
  });
});

describe('findingMarkers', () => {
  it('converts located findings into positioned, colored markers', () => {
    const out = findingMarkers(
      [finding('oob-1', 'high', { x: 120, y: 40 })],
      ALL
    );
    expect(out).toEqual([
      {
        id: 'oob-1',
        entityId: 7,
        severity: 'high',
        x: 120,
        y: 40,
        title: 't-oob-1',
        color: SEVERITY_COLORS.high,
      },
    ]);
  });

  it('drops findings without a location (cannot be placed on canvas)', () => {
    const out = findingMarkers(
      [finding('geom-1', 'high', null), finding('oob-2', 'high', { x: 1, y: 2 })],
      ALL
    );
    expect(out.map((m) => m.id)).toEqual(['oob-2']);
  });

  it('respects the severity filter (same semantics as the findings list)', () => {
    const list = [
      finding('h', 'high', { x: 0, y: 0 }),
      finding('m', 'medium', { x: 1, y: 1 }),
      finding('l', 'low', { x: 2, y: 2 }),
    ];
    expect(findingMarkers(list, { high: false, medium: true, low: true }).map((m) => m.id)).toEqual(['m', 'l']);
    expect(findingMarkers(list, { high: true, medium: false, low: false }).map((m) => m.id)).toEqual(['h']);
    expect(findingMarkers(list, { high: false, medium: false, low: false })).toEqual([]);
  });

  it('preserves input order for stable keyed rendering', () => {
    const list = [
      finding('b', 'low', { x: 1, y: 1 }),
      finding('a', 'high', { x: 0, y: 0 }),
    ];
    expect(findingMarkers(list, ALL).map((m) => m.id)).toEqual(['b', 'a']);
  });

  it('handles null/undefined findings input', () => {
    expect(findingMarkers(null, ALL)).toEqual([]);
    expect(findingMarkers(undefined, ALL)).toEqual([]);
  });
});
