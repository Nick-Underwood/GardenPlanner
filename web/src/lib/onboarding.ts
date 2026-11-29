import { browser } from '$app/environment';

const ONBOARDING_KEY = 'hpOnboardingStep';
const ONBOARDING_HISTORY_KEY = 'hpOnboardingHistory';

export const ONBOARDING_STEPS = ['welcome', 'garden', 'plants', 'map', 'tasks', 'done'] as const;
export type OnboardingStep = typeof ONBOARDING_STEPS[number];

export function loadInitialStep(): string {
  if (browser && typeof localStorage !== 'undefined') {
    return localStorage.getItem(ONBOARDING_KEY) ?? 'welcome';
  }
  return 'welcome';
}

export function getHistory(): string[] {
  if (!browser || typeof localStorage === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(ONBOARDING_HISTORY_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveStep(step: string, history: string[]): void {
  if (!browser || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ONBOARDING_KEY, step);
    localStorage.setItem(ONBOARDING_HISTORY_KEY, JSON.stringify(history));
  } catch {
    // ignore storage failures
  }
}

export function stepIndex(step: string): number {
  return ONBOARDING_STEPS.indexOf(step as OnboardingStep);
}

export function totalSteps(): number {
  return ONBOARDING_STEPS.length;
}

export function progressLabel(step: string): string {
  const idx = stepIndex(step);
  return `${idx + 1} / ${totalSteps() - 1}`;
}

export function canGoBack(step: string): boolean {
  return step !== 'welcome' && stepIndex(step) > 0;
}

export function goBack(step: string): string {
  const idx = stepIndex(step);
  if (idx <= 0) return step;
  return ONBOARDING_STEPS[idx - 1];
}
