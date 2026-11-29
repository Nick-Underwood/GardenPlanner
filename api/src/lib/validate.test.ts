import { describe, expect, it } from 'vitest';
import { asBool, asDate, asInt, asSafeString, asSourceType, parsePagination, requireInt, requireString } from './validate.js';

describe('shared validation helpers', () => {
  it('parses integers and rejects non-integers', () => {
    expect(asInt('12')).toBe(12);
    expect(asInt(7)).toBe(7);
    expect(asInt('2.5')).toBeNull();
    expect(requireInt('0')).toBeUndefined();
    expect(requireInt('9')).toBe(9);
  });

  it('validates booleans and dates', () => {
    expect(asBool('true')).toBe(true);
    expect(asBool(false)).toBe(false);
    expect(asBool('nope')).toBeNull();

    expect(asDate('2026-04-20')).toBe('2026-04-20');
    expect(asDate('04/20/2026')).toBeUndefined();
    expect(asDate('')).toBeNull();
  });

  it('applies bounded string and source-type guards', () => {
    expect(asSafeString('  ok  ', 10)).toBe('ok');
    expect(asSafeString('toolongvalue', 4)).toBeUndefined();
    expect(requireString('   ', 10)).toBeUndefined();
    expect(requireString('garden', 10)).toBe('garden');

    expect(asSourceType(undefined)).toBe('manual');
    expect(asSourceType('guide')).toBe('guide');
    expect(asSourceType('invalid')).toBeUndefined();
  });

  it('parses pagination with defaults and rejects invalid values', () => {
    expect(parsePagination({})).toEqual({ limit: 100, offset: 0 });
    expect(parsePagination({ limit: '25' })).toEqual({ limit: 25, offset: 0 });
    expect(parsePagination({ offset: '10' })).toEqual({ limit: 100, offset: 10 });
    expect(parsePagination({ limit: '0' })).toBeNull();
    expect(parsePagination({ limit: '999' })).toBeNull();
    expect(parsePagination({ offset: '-1' })).toBeNull();
    expect(parsePagination({ limit: 'nope' })).toBeNull();
  });
});
