import { describe, expect, it } from 'vitest';
import { parseRouteId } from './validate-route.js';

describe('parseRouteId', () => {
  it('accepts positive integers', () => {
    expect(parseRouteId('7')).toBe(7);
    expect(parseRouteId(9)).toBe(9);
  });

  it('rejects non-positive and invalid values', () => {
    expect(parseRouteId(0)).toBeUndefined();
    expect(parseRouteId(-2)).toBeUndefined();
    expect(parseRouteId('abc')).toBeUndefined();
    expect(parseRouteId(undefined)).toBeUndefined();
  });
});
