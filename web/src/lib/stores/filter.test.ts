import { describe, it, expect, beforeEach } from 'vitest';
import { filterStore, type TaskFilter, type TaskFilterState } from './filter.js';

describe('filterStore', () => {
  beforeEach(() => {
    filterStore.clearFilters();
  });

  it('initializes with all filters cleared', () => {
    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBeNull();
    unsub();
  });

  it('setFilter("all") clears all filters', () => {
    filterStore.setFilterDone(false); // set to pending
    filterStore.setFilter('all');

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBeNull();
    unsub();
  });

  it('setFilter with time filter clears filterDone', () => {
    filterStore.setFilterDone(false); // set to pending first

    filterStore.setFilter('today');

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('today');
    expect(state.filterDone).toBeNull();
    unsub();
  });

  it('setFilterDone(null) clears all filters', () => {
    filterStore.setFilter('week'); // set a time filter

    filterStore.setFilterDone(null);

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBeNull();
    unsub();
  });

  it('setFilterDone(false) sets pending filter and clears time filter', () => {
    filterStore.setFilter('overdue'); // set a time filter

    filterStore.setFilterDone(false);

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBe(false);
    unsub();
  });

  it('setFilterDone(true) sets done filter and clears time filter', () => {
    filterStore.setFilter('today'); // set a time filter

    filterStore.setFilterDone(true);

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBe(true);
    unsub();
  });

  it('mutually exclusive: only one filter active at a time', () => {
    // Time filter + Done filter should be mutually exclusive
    filterStore.setFilter('week');
    filterStore.setFilterDone(false);

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBe(false);

    filterStore.setFilter('overdue');
    expect(state.filter).toBe('overdue');
    expect(state.filterDone).toBeNull();
    unsub();
  });

  it('clearFilters resets to defaults', () => {
    filterStore.setFilterDone(true);

    filterStore.clearFilters();

    let state: TaskFilterState = { filter: 'all', filterDone: null };
    const unsub = filterStore.subscribe((v) => { state = v; });
    expect(state.filter).toBe('all');
    expect(state.filterDone).toBeNull();
    unsub();
  });
});