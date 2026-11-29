import { describe, it, expect } from 'vitest';
import {
  computeZoneSpec,
  suggestPlantEmitters,
  normalizeWater,
  type ZoneSpecInput,
} from './dripEmitter.js';

describe('computeZoneSpec', () => {
  it('computes a single-line bed correctly', () => {
    const input: ZoneSpecInput = {
      areaSqFt: 100, // 10ft x 10ft
      emitterSpacingIn: 12, // 1 emitter per foot
      emitterGph: 1.0,
      lineSpacingIn: 0, // single line down the length
      runMinutesPerDay: 30,
    };
    const r = computeZoneSpec(input);
    // Single line ~10ft, 1 emitter/ft => ~10 emitters.
    expect(r.lines).toBe(1);
    expect(r.emitterCount).toBe(10);
    expect(r.tubingFt).toBe(10);
    expect(r.totalGph).toBe(10.0);
    expect(r.gallonsPerDay).toBe(5.0); // 10 GPH * 0.5h
  });

  it('adds parallel lines when lineSpacing is set', () => {
    const input: ZoneSpecInput = {
      areaSqFt: 100, // 10ft x 10ft bed
      emitterSpacingIn: 12,
      emitterGph: 1.0,
      lineSpacingIn: 12, // a line every foot across 10ft => ~10 lines
      runMinutesPerDay: 20,
    };
    const r = computeZoneSpec(input);
    expect(r.lines).toBeGreaterThan(1);
    // More lines => more emitters and more tubing than the single-line case.
    expect(r.emitterCount).toBeGreaterThan(10);
    expect(r.tubingFt).toBeGreaterThan(10);
  });

  it('clamps negative/zero inputs to safe values', () => {
    const r = computeZoneSpec({
      areaSqFt: -5,
      emitterSpacingIn: 0,
      emitterGph: -1,
      lineSpacingIn: -3,
      runMinutesPerDay: -10,
    });
    expect(r.emitterCount).toBe(0);
    expect(r.lines).toBe(1);
    expect(r.totalGph).toBe(0);
    expect(r.gallonsPerDay).toBe(0);
  });

  it('never returns fractional emitters or GPH (ceil + 2dp round)', () => {
    const r = computeZoneSpec({
      areaSqFt: 37,
      emitterSpacingIn: 9,
      emitterGph: 0.5,
      lineSpacingIn: 0,
      runMinutesPerDay: 17,
    });
    expect(Number.isInteger(r.emitterCount)).toBe(true);
    expect(Number.isInteger(r.tubingFt)).toBe(true);
    expect(r.totalGph).toBe(Math.round(r.totalGph * 100) / 100);
  });
});

describe('suggestPlantEmitters', () => {
  it('always returns exactly 3 options', () => {
    for (const water of ['low', 'moderate', 'high'] as const) {
      const s = suggestPlantEmitters({ water });
      expect(s).toHaveLength(3);
      expect(s.map((x) => x.option)).toEqual([1, 2, 3]);
    }
  });

  it('scales daily run time by water need', () => {
    const low = suggestPlantEmitters({ water: 'low' })[0];
    const high = suggestPlantEmitters({ water: 'high' })[0];
    expect(high.runMinutesPerDay).toBeGreaterThan(low.runMinutesPerDay);
  });

  it('option 3 uses two emitters for more water per plant', () => {
    const s = suggestPlantEmitters({ water: 'moderate' });
    expect(s[2].emittersPerPlant).toBe(2);
    expect(s[2].gallonsPerPlantPerDay).toBeGreaterThan(s[0].gallonsPerPlantPerDay);
  });

  it('computes gallons per plant per day from run time', () => {
    const s = suggestPlantEmitters({ water: 'moderate' }); // 20 min, 1x1.0GPH
    expect(s[1].gallonsPerPlantPerDay).toBeCloseTo(1.0 * (20 / 60), 2); // ~0.33
  });
});

describe('normalizeWater', () => {
  it('maps known values and defaults unknowns to moderate', () => {
    expect(normalizeWater('low')).toBe('low');
    expect(normalizeWater('high')).toBe('high');
    expect(normalizeWater('moderate')).toBe('moderate');
    expect(normalizeWater('bogus')).toBe('moderate');
    expect(normalizeWater(null)).toBe('moderate');
  });
});
