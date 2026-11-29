// Global keyboard shortcut registry.
// Contextual shortcuts: N/T/L/G guarded against form fields.
// First-class commands available from the cheat sheet (opened with `?`).

export type ShortcutContext = 'global' | 'library' | 'today' | 'map' | 'tasks';

export interface ShortcutDef {
  key: string; // single character, e.g. 'n', 't', 'l', 'g', '?'
  label: string;
  context: ShortcutContext | 'global';
  description: string;
}

// Master list — used to render the cheat sheet and detect conflicts.
export const SHORTCUTS: ShortcutDef[] = [
  { key: '?', label: '?', context: 'global', description: 'Show keyboard shortcuts' },
  { key: 'k', label: 'Ctrl/Cmd+K', context: 'global', description: 'Open command palette' },
  { key: 'z', label: 'Ctrl/Cmd+Z', context: 'global', description: 'Undo last action' },
  { key: 'n', label: 'N', context: 'global', description: 'New plant (library) / new task (others)' },
  { key: 't', label: 'T', context: 'global', description: 'New task' },
  { key: 'l', label: 'L', context: 'library', description: 'Focus library search' },
  { key: 'g', label: 'G', context: 'global', description: 'Go to garden map' },
  { key: 'j', label: 'J', context: 'global', description: 'Next item' },
  { key: 'k', label: 'K', context: 'global', description: 'Previous item' },
];

const isEditableTarget = (el: EventTarget | null): boolean => {
  if (!el) return false;
  // Duck-typed: works with real HTMLElement in the browser and with plain
  // mock objects in unit tests (no jsdom dependency needed).
  const node = el as { tagName?: string; isContentEditable?: boolean };
  const tag = node.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (node.isContentEditable) return true;
  return false;
};

/**
 * Returns true if the event should be treated as a shortcut (i.e. not typed into a field).
 * Meta/Ctrl combos (palette, undo) are always allowed even in fields.
 */
export function isShortcutAllowed(event: KeyboardEvent): boolean {
  // Modifier combos (Ctrl/Cmd) always pass through to their handlers.
  if (event.ctrlKey || event.metaKey) return true;
  // Plain single-key shortcuts are suppressed while editing text.
  return !isEditableTarget(event.target);
}

/** Detect duplicate plain-key bindings within the same context. */
export function findConflicts(): string[] {
  const seen = new Map<string, string>();
  const conflicts: string[] = [];
  for (const s of SHORTCUTS) {
    if (s.key === '?') continue;
    // Modifier combos (Ctrl/Cmd+K, Ctrl/Cmd+Z) never collide with a plain
    // single-key binding of the same letter, so exclude them from the check.
    if (/ctrl|cmd/i.test(s.label)) continue;
    const k = `${s.context}:${s.key.toLowerCase()}`;
    if (seen.has(k)) conflicts.push(`Conflict: "${s.key}" in ${s.context} (${seen.get(k)} vs ${s.label})`);
    seen.set(k, s.label);
  }
  return conflicts;
}
