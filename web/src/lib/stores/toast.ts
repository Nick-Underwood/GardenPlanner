import { writable, type Writable } from 'svelte/store';

export type ToastType = 'info' | 'success' | 'error' | 'warning';

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
  duration: number;
  undoAction: (() => void) | null;
  undoLabel: string;
}

export const toastStore: Writable<Toast[]> = writable([]);

let toastId = 0;

export function toast(
  message: string,
  type: ToastType = 'info',
  duration = 3000,
  undoAction: (() => void) | null = null,
  undoLabel = 'Undo',
): number {
  const id = ++toastId;
  toastStore.update((t) => [...t, { id, message, type, duration, undoAction, undoLabel }]);
  if (duration > 0) {
    setTimeout(() => dismiss(id), duration);
  }
  return id;
}

export function dismiss(id: number): void {
  toastStore.update((t) => t.filter((n) => n.id !== id));
}

export function dismissAll(): void {
  toastStore.set([]);
}
