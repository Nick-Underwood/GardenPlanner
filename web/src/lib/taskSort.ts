const STORAGE_KEY = 'hp_task_sort';

export type SortKey = 'name' | 'daysToMaturity';
export type SortDir = 'asc' | 'desc';

export interface SortState {
  key: SortKey;
  dir: SortDir;
}

const defaults: SortState = { key: 'name' as SortKey, dir: 'asc' as SortDir };

export function loadSortState(): SortState {
  if (typeof localStorage === 'undefined') return { ...defaults };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.key === 'string' && typeof parsed.dir === 'string') {
      return parsed as SortState;
    }
  } catch {
    // ignore parse errors
  }
  return { ...defaults };
}

export function saveSortState(state: SortState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage unavailable — in-memory only
  }
}

export function sortComparator(a: { name: string; daysToMaturity: number }, b: { name: string; daysToMaturity: number }, key: SortKey, dir: SortDir): number {
  let cmp = 0;
  if (key === 'name') {
    cmp = a.name.localeCompare(b.name);
  } else if (key === 'daysToMaturity') {
    cmp = a.daysToMaturity - b.daysToMaturity;
  }
  return dir === 'desc' ? -cmp : cmp;
}
