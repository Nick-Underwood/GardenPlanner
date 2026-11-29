import { describe, expect, it } from 'vitest';
import { shouldAutoOpenAnalysis } from './analysisMode.js';

describe('shouldAutoOpenAnalysis', () => {
  it('returns true when analysis=1 is set', () => {
    expect(shouldAutoOpenAnalysis(new URL('https://example.test/?analysis=1'))).toBe(true);
  });

  it('returns false when analysis param is missing or not enabled', () => {
    expect(shouldAutoOpenAnalysis(new URL('https://example.test/'))).toBe(false);
    expect(shouldAutoOpenAnalysis(new URL('https://example.test/?analysis=0'))).toBe(false);
    expect(shouldAutoOpenAnalysis(new URL('https://example.test/?analysis=true'))).toBe(false);
  });
});
