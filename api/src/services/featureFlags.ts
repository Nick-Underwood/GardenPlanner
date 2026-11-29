export type FeatureFlag =
  | 'homestead.livestock'
  | 'homestead.beekeeping'
  | 'homestead.preservation'
  | 'homestead.equipment'
  | 'planner.weatherPrompts'
  | 'planner.recommendations';

const defaults: Record<FeatureFlag, boolean> = {
  'homestead.livestock': true,
  'homestead.beekeeping': true,
  'homestead.preservation': true,
  'homestead.equipment': true,
  'planner.weatherPrompts': true,
  'planner.recommendations': true,
};

export function getFeatureFlags(): Record<FeatureFlag, boolean> {
  const copy = { ...defaults };
  for (const key of Object.keys(copy) as FeatureFlag[]) {
    const envKey = `FLAG_${key.replace(/[.]/g, '_').toUpperCase()}`;
    const envVal = process.env[envKey];
    if (envVal === '0' || envVal === 'false') copy[key] = false;
    if (envVal === '1' || envVal === 'true') copy[key] = true;
  }
  return copy;
}
