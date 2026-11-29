// App-level command-palette actions beyond map/navigation (Milestone 3).
// "Create plant", "Set reminder", "Jump to garden" become first-class commands.
import { goto } from '$app/navigation';
import type { PaletteCommandItem } from './paletteMapActions.js';

type GotoFn = (href: string) => void | Promise<unknown>;

export function buildAppCommandItems(gotoFn: GotoFn): PaletteCommandItem[] {
  return [
    {
      id: 'app-create-plant',
      label: 'Create plant',
      detail: 'Open the library and start a new custom plant',
      run: () => {
        gotoFn('/library');
        // Defer so the library page can pick up the intent via a custom event.
        setTimeout(() => window.dispatchEvent(new CustomEvent('gp:create-plant')), 120);
      },
    },
    {
      id: 'app-set-reminder',
      label: 'Set care reminder',
      detail: 'Capture a care reminder task',
      run: () => {
        gotoFn('/tasks');
        setTimeout(() => window.dispatchEvent(new CustomEvent('gp:new-task', { detail: { category: 'care' } })), 120);
      },
    },
    {
      id: 'app-jump-garden',
      label: 'Jump to garden map',
      detail: 'Open the map / design studio for the active garden',
      run: () => gotoFn('/'),
    },
    {
      id: 'app-new-task',
      label: 'New task',
      detail: 'Capture a quick task',
      run: () => {
        gotoFn('/tasks');
        setTimeout(() => window.dispatchEvent(new CustomEvent('gp:new-task')), 120);
      },
    },
  ];
}
