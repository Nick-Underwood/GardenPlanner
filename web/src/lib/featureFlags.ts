export type FeatureFlag =
  | 'homestead.livestock'
  | 'homestead.beekeeping'
  | 'homestead.preservation'
  | 'homestead.equipment'
  | 'planner.weatherPrompts'
  | 'planner.recommendations'
  | 'planner.trendInsights';

const DEFAULT_FLAGS: Record<FeatureFlag, boolean> = {
  // ARCHIVED per FEATURE_FREEZE.md — homestead modules soft-deleted (API routes
  // deregistered, pages kept on disk). Default OFF; re-enable via localStorage
  // 'hpFeatureFlags' override if a human needs to reach historical data.
  'homestead.livestock': false,
  'homestead.beekeeping': false,
  'homestead.preservation': false,
  'homestead.equipment': false,
  'planner.weatherPrompts': true,
  'planner.recommendations': true,
  'planner.trendInsights': true,
};

function readOverrides(): Partial<Record<FeatureFlag, boolean>> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem('hpFeatureFlags');
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<FeatureFlag, boolean>>;
  } catch {
    try {
      localStorage.removeItem('hpFeatureFlags');
    } catch {
      // Ignore storage cleanup failures.
    }
    return {};
  }
}

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  const overrides = readOverrides();
  return overrides[flag] ?? DEFAULT_FLAGS[flag];
}
