/**
 * Drip emitter suggestion engine (MAP / #91).
 *
 * Pure, dependency-free calculations shared by the API and the web UI.
 * No I/O, no mutation of inputs. Every function takes plain inputs and
 * returns plain outputs so it can be unit-tested in isolation.
 */

export type WaterNeed = 'low' | 'moderate' | 'high';

export interface ZoneSpecInput {
  /** Planted area of the bed/zone in square feet. */
  areaSqFt: number;
  /** Spacing between individual emitters along a drip line, in inches. */
  emitterSpacingIn: number;
  /** Flow rate of each emitter, gallons per hour (GPH). */
  emitterGph: number;
  /** Spacing between parallel drip lines (rows), in inches. 0 = single line. */
  lineSpacingIn: number;
  /** Desired daily run time, in minutes. */
  runMinutesPerDay: number;
}

export interface ZoneSpecResult {
  emitterCount: number;
  totalGph: number;
  tubingFt: number;
  lines: number;
  gallonsPerDay: number;
}

/** Inches-per-foot constant, kept local to stay pure/testable. */
const IN_PER_FT = 12;

/**
 * Compute a drip zone specification from physical inputs.
 * All rounding is explicit and conservative (ceil) so the real-world install
 * always meets or exceeds the requested density.
 */
export function computeZoneSpec(input: ZoneSpecInput): ZoneSpecResult {
  const areaSqFt = Math.max(0, input.areaSqFt);
  const emitterSpacingIn = Math.max(1, input.emitterSpacingIn);
  const emitterGph = Math.max(0, input.emitterGph);
  const lineSpacingIn = Math.max(0, input.lineSpacingIn);
  const runMinutesPerDay = Math.max(0, input.runMinutesPerDay);

  // Emitters per linear foot of a single line.
  const emittersPerFt = IN_PER_FT / emitterSpacingIn;

  // Number of parallel lines. lineSpacingIn === 0 means a single line running
  // the length of the bed; otherwise we divide the bed width (≈ sqrt(area) for
  // a square bed) by the line spacing.
  const bedLengthFt = Math.sqrt(areaSqFt);
  const lineCount = lineSpacingIn > 0
    ? Math.max(1, Math.ceil((bedLengthFt * IN_PER_FT) / lineSpacingIn))
    : 1;
  const tubingFt = Math.ceil(bedLengthFt * lineCount);

  const emitterCount = Math.ceil(tubingFt * emittersPerFt * lineCount);
  const totalGph = Math.round(emitterCount * emitterGph * 100) / 100;
  const gallonsPerDay = Math.round(totalGph * (runMinutesPerDay / 60) * 100) / 100;

  return { emitterCount, totalGph, tubingFt, lines: lineCount, gallonsPerDay };
}

export interface PlantSuggestion {
  /** Which of the 3 options this is (1-indexed for UI). */
  option: number;
  label: string;
  emittersPerPlant: number;
  emitterGph: number;
  /** Recommended daily run time in minutes for this plant's water need. */
  runMinutesPerDay: number;
  /** Gallons per day delivered to a single plant. */
  gallonsPerPlantPerDay: number;
  note: string;
}

/**
 * Produce 3 drip-emitter suggestions for a single plant, scaled by its
 * water need (from plant_templates.water) and spacing.
 *
 * The three options represent a low / medium / high effort install so the
 * gardener can pick based on available parts and budget:
 *   - Option 1: single low-flow emitter at the plant (minimum)
 *   - Option 2: single standard emitter at the plant (typical)
 *   - Option 3: two standard emitters (high-demand / large root zone)
 */
export function suggestPlantEmitters(opts: {
  water: WaterNeed;
  spacingIn?: number | null;
}): PlantSuggestion[] {
  const water = opts.water ?? 'moderate';
  // Daily run minutes baseline by water need (drip, 1–2 GPH emitters).
  const runByNeed: Record<WaterNeed, number> = { low: 12, moderate: 20, high: 30 };
  const baseRun = runByNeed[water];

  const options: Array<{ emittersPerPlant: number; gph: number; label: string; note: string }> = [
    { emittersPerPlant: 1, gph: 0.5, label: 'Minimal — 1× 0.5 GPH', note: 'Cheapest install; adequate for low-demand or well-mulched plants.' },
    { emittersPerPlant: 1, gph: 1.0, label: 'Standard — 1× 1.0 GPH', note: 'Default choice for most vegetables and herbs.' },
    { emittersPerPlant: 2, gph: 1.0, label: 'Heavy — 2× 1.0 GPH', note: 'For high-water or large-root plants (tomato, squash, cane fruit).' },
  ];

  return options.map((o, i) => {
    const gallonsPerPlantPerDay = Math.round(o.emittersPerPlant * o.gph * (baseRun / 60) * 100) / 100;
    return {
      option: i + 1,
      label: o.label,
      emittersPerPlant: o.emittersPerPlant,
      emitterGph: o.gph,
      runMinutesPerDay: baseRun,
      gallonsPerPlantPerDay,
      note: o.note,
    };
  });
}

/** Map a free-form plant water string to the canonical enum (defensive). */
export function normalizeWater(value: string | null | undefined): WaterNeed {
  if (value === 'low') return 'low';
  if (value === 'high') return 'high';
  return 'moderate';
}
