import { describe, it, expect } from 'vitest';
import { isShortcutAllowed, findConflicts, SHORTCUTS } from './shortcuts.js';

// Minimal DOM shim so isShortcutAllowed's target checks work under Node.
function makeEl(tag: string): { tagName: string; isContentEditable: boolean } {
  return { tagName: tag.toUpperCase(), isContentEditable: false };
}

describe('shortcuts', () => {
  it('exposes a non-empty master list', () => {
    expect(SHORTCUTS.length).toBeGreaterThan(0);
  });

  it('detects no conflicts in the current mapping', () => {
    expect(findConflicts()).toHaveLength(0);
  });

  it('allows modifier combos even inside editable targets', () => {
    const evt = { key: 'z', ctrlKey: true, metaKey: false, altKey: false, target: makeEl('input') } as unknown as KeyboardEvent;
    expect(isShortcutAllowed(evt)).toBe(true);
  });

  it('suppresses plain single-key shortcuts inside editable targets', () => {
    const evt = { key: 'n', ctrlKey: false, metaKey: false, altKey: false, target: makeEl('textarea') } as unknown as KeyboardEvent;
    expect(isShortcutAllowed(evt)).toBe(false);
  });

  it('allows plain single-key shortcuts on non-editable targets', () => {
    const evt = { key: 'n', ctrlKey: false, metaKey: false, altKey: false, target: makeEl('body') } as unknown as KeyboardEvent;
    expect(isShortcutAllowed(evt)).toBe(true);
  });
});
