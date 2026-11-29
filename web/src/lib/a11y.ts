/** Focus management utilities for accessible modal and dialog interactions. */

/**
 * Trap keyboard focus within a container element.
 * Tab cycles through focusable children only; Shift+Tab reverses.
 * Returns a cleanup function that removes the keydown listener.
 */
export function trapFocus(container: HTMLElement): () => void {
  const focusableSelector =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function handler(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;

    const focusable = Array.from(
      container.querySelectorAll<HTMLElement>(focusableSelector),
    ).filter((el) => el.offsetParent !== null); // exclude hidden elements

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  container.addEventListener('keydown', handler);
  return () => container.removeEventListener('keydown', handler);
}

/**
 * Return focus to the element that triggered the dialog/modal.
 * Call this when closing a modal to restore the user's context.
 */
export function returnFocus(triggerEl: HTMLElement | null): void {
  if (triggerEl && typeof triggerEl.focus === 'function') {
    triggerEl.focus();
  }
}

/**
 * Store the currently focused element and return a function to restore it.
 * Useful for opening a dialog: saveTrigger = storeFocus(); ... close: restoreFocus(saveTrigger).
 */
export function storeFocus(): HTMLElement | null {
  return document.activeElement as HTMLElement | null;
}
