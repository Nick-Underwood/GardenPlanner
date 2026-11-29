import { describe, expect, it } from 'vitest';
import { countFindings, filterFindings } from '../validationFindings';
import type { DesignValidationFinding } from '../types';

function finding(
  id: string,
  severity: DesignValidationFinding['severity'],
  overrides: Partial<DesignValidationFinding> = {}
): DesignValidationFinding {
  return {
    id,
    entityId: 1,
    severity,
    title: `t-${id}`,
    detail: `d-${id}`,
    location: null,
    ...overrides,
  };
}

const SAMPLE: DesignValidationFinding[] = [
  finding('oob-1', 'high'),
  finding('overlap-1-2', 'medium'),
  finding('tiny-3', 'medium'),
  finding('label-4', 'low'),
];

const ALL = { high: true, medium: true, low: true };

describe('filterFindings', () => {
  it('returns everything when all severities are enabled', () => {
    expect(filterFindings(SAMPLE, ALL)).toEqual(SAMPLE);
  });

  it('returns a fresh array (does not mutate or alias input)', () => {
    const out = filterFindings(SAMPLE, ALL);
    expect(out).not.toBe(SAMPLE);
    expect(SAMPLE).toHaveLength(4);
  });

  it('drops high findings when high is disabled', () => {
    const out = filterFindings(SAMPLE, { ...ALL, high: false });
    expect(out.map((f) => f.id)).toEqual(['overlap-1-2', 'tiny-3', 'label-4']);
  });

  it('drops medium findings when medium is disabled', () => {
    const out = filterFindings(SAMPLE, { ...ALL, medium: false });
    expect(out.map((f) => f.id)).toEqual(['oob-1', 'label-4']);
  });

  it('drops low findings when low is disabled', () => {
    const out = filterFindings(SAMPLE, { ...ALL, low: false });
    expect(out.map((f) => f.id)).toEqual(['oob-1', 'overlap-1-2', 'tiny-3']);
  });

  it('returns empty when all severities are disabled', () => {
    expect(filterFindings(SAMPLE, { high: false, medium: false, low: false })).toEqual([]);
  });

  it('treats unknown severities as low (legacy inline behavior)', () => {
    const weird = [finding('mystery', 'weird' as DesignValidationFinding['severity'])];
    expect(filterFindings(weird, { high: true, medium: true, low: false })).toEqual([]);
    expect(filterFindings(weird, { high: false, medium: false, low: true })).toHaveLength(1);
  });

  it('handles null/undefined findings input', () => {
    expect(filterFindings(null, ALL)).toEqual([]);
    expect(filterFindings(undefined, ALL)).toEqual([]);
  });

  it('preserves input order', () => {
    const reversed = [...SAMPLE].reverse();
    expect(filterFindings(reversed, ALL).map((f) => f.id)).toEqual(
      reversed.map((f) => f.id)
    );
  });
});

describe('countFindings', () => {
  it('counts each severity bucket and the total', () => {
    expect(countFindings(SAMPLE)).toEqual({ total: 4, high: 1, medium: 2, low: 1 });
  });

  it('buckets unknown severities as low', () => {
    const list = [...SAMPLE, finding('mystery', 'weird' as DesignValidationFinding['severity'])];
    expect(countFindings(list)).toEqual({ total: 5, high: 1, medium: 2, low: 2 });
  });

  it('returns zeros for empty/null input', () => {
    expect(countFindings([])).toEqual({ total: 0, high: 0, medium: 0, low: 0 });
    expect(countFindings(null)).toEqual({ total: 0, high: 0, medium: 0, low: 0 });
    expect(countFindings(undefined)).toEqual({ total: 0, high: 0, medium: 0, low: 0 });
  });
});
