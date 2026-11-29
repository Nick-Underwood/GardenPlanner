import { writable } from 'svelte/store';

export type TaskFilter = 'all' | 'today' | 'week' | 'overdue';

export interface TaskFilterState {
  filter: TaskFilter;
  filterDone: boolean | null; // null = all, false = pending, true = done
}

function createFilterStore() {
  const defaults: TaskFilterState = {
    filter: 'all',
    filterDone: null,
  };

  const { subscribe, set, update } = writable<TaskFilterState>(defaults);

  return {
    subscribe,
    set,
    update,
    setFilter: (filter: TaskFilter) => {
      if (filter === 'all') {
        // "All" clears all filters
        set({ filter: 'all', filterDone: null });
      } else {
        // Time filters clear filterDone and set the time filter
        update((s) => ({ ...s, filter, filterDone: null }));
      }
    },
    setFilterDone: (filterDone: boolean | null) => {
      if (filterDone === null) {
        // "All" selected for done filter - clear all
        set({ filter: 'all', filterDone: null });
      } else {
        // "Pending" or "Done" sets filterDone and clears time filter
        update((s) => ({ ...s, filter: 'all', filterDone }));
      }
    },
    clearFilters: () => set(defaults),
  };
}

export const filterStore = createFilterStore();