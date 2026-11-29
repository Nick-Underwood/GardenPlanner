// Minimal HTML5 drag-and-drop helpers. No dependencies; works offline.
// Used for reordering tasks and assigning plants to garden beds.

export interface DropTarget {
  id: string;
  accepts: string; // MIME-ish type, e.g. 'application/x-task' or 'application/x-plant'
  onDrop: (data: DragData, targetId: string) => void;
}

export interface DragData {
  type: string; // matches DropTarget.accepts
  id: string | number;
  payload?: unknown;
}

const MIME_PREFIX = 'application/x-';

function mimeFor(type: string): string {
  return type.startsWith(MIME_PREFIX) ? type : `${MIME_PREFIX}${type}`;
}

/** Wire up a draggable element. Call in onMount; returns a cleanup fn. */
export function makeDraggable(
  el: HTMLElement,
  data: DragData,
  opts: { handle?: string; onStart?: () => void; onEnd?: () => void } = {},
): { destroy(): void } {
  const handle = opts.handle ? (el.querySelector(opts.handle) as HTMLElement | null) : el;
  if (!handle) return { destroy() {} };

  const down = (e: PointerEvent) => {
    // only primary button / touch
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    handle.setPointerCapture(e.pointerId);
  };
  const up = (e: PointerEvent) => {
    try { handle.releasePointerCapture(e.pointerId); } catch { /* noop */ }
  };

  const dragstart = (e: DragEvent) => {
    if (!e.dataTransfer) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(mimeFor(data.type), JSON.stringify(data));
    // Fallback for browsers that require text/plain
    e.dataTransfer.setData('text/plain', JSON.stringify(data));
    el.classList.add('dnd-dragging');
    opts.onStart?.();
  };
  const dragend = () => {
    el.classList.remove('dnd-dragging');
    opts.onEnd?.();
  };

  el.draggable = true;
  el.addEventListener('dragstart', dragstart);
  el.addEventListener('dragend', dragend);
  handle.addEventListener('pointerdown', down);
  handle.addEventListener('pointerup', up);

  return {
    destroy() {
      el.removeEventListener('dragstart', dragstart);
      el.removeEventListener('dragend', dragend);
      handle.removeEventListener('pointerdown', down);
      handle.removeEventListener('pointerup', up);
      el.draggable = false;
    }
  };
}

/** Wire up a drop zone. Call in onMount; returns a cleanup fn. */
export function makeDropTarget(
  el: HTMLElement,
  target: Omit<DropTarget, 'onDrop'> & { onDrop: (data: DragData) => void },
): { destroy(): void } {
  const dragover = (e: DragEvent) => {
    if (!e.dataTransfer) return;
    // Only allow if we accept this type
    const hasType = e.dataTransfer.types.includes(mimeFor(target.accepts)) ||
      e.dataTransfer.types.includes('text/plain');
    if (!hasType) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('dnd-over');
  };
  const dragleave = (e: DragEvent) => {
    if (e.relatedTarget && el.contains(e.relatedTarget as Node)) return;
    el.classList.remove('dnd-over');
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    el.classList.remove('dnd-over');
    if (!e.dataTransfer) return;
    const raw = e.dataTransfer.getData(mimeFor(target.accepts)) ||
      e.dataTransfer.getData('text/plain');
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as DragData;
      target.onDrop(data);
    } catch {
      /* ignore malformed payloads */
    }
  };

  el.addEventListener('dragover', dragover);
  el.addEventListener('dragleave', dragleave);
  el.addEventListener('drop', drop);

  return {
    destroy() {
      el.removeEventListener('dragover', dragover);
      el.removeEventListener('dragleave', dragleave);
      el.removeEventListener('drop', drop);
    }
  };
}
