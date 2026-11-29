import { describe, it, expect } from 'vitest';
import { sortComparator } from '../taskSort.js';

describe('taskSort', () => {
  const sample = [
    { name: 'Zucchini', daysToMaturity: 60 },
    { name: 'Apple', daysToMaturity: 90 },
    { name: 'Basil', daysToMaturity: 65 },
  ];

  it('sorts alphabetically asc', () => {
    expect(sortComparator(sample[1], sample[2], 'name', 'asc')).toBeLessThan(0);
    expect(sortComparator(sample[2], sample[1], 'name', 'asc')).toBeGreaterThan(0);
  });

  it('sorts alphabetically desc', () => {
    expect(sortComparator(sample[0], sample[2], 'name', 'desc')).toBeLessThan(0);
  });

  it('sorts by daysToMaturity asc', () => {
    expect(sortComparator(sample[0], sample[1], 'daysToMaturity', 'asc')).toBeLessThan(0);
  });

  it('sorts by daysToMaturity desc', () => {
    expect(sortComparator(sample[1], sample[0], 'daysToMaturity', 'desc')).toBeLessThan(0);
  });
});