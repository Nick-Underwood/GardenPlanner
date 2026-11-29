// MAP-303: command-palette map actions, extracted from +layout.svelte so the
// action wiring (navigation + mapView store mutations + hotkey documentation)
// is unit-testable without mounting the layout component.
import { DESIGN_TOOL_OPTIONS } from './designTools.js';
import { mapViewStore } from './stores/mapView.js';

export type PaletteCommandItem = {
  id: string;
  label: string;
  detail: string;
  run: () => void | Promise<void>;
};

type GotoFn = (href: string) => void | Promise<unknown>;

/**
 * Build the "Map: …" command-palette items.
 *
 * `gotoFn` is injected (SvelteKit's `goto` in the app, a spy in tests) so the
 * items stay pure with respect to navigation while mutating the shared
 * mapViewStore directly — matching the previous inline behavior exactly.
 */
export function buildMapCommandItems(gotoFn: GotoFn): PaletteCommandItem[] {
  return [
    {
      id: 'map-design-studio',
      label: 'Map: open design studio',
      detail: 'Switch the map into design mode and open drawing tools',
      run: () => {
        gotoFn('/');
        mapViewStore.update((state) => ({ ...state, mode: 'design-studio' }));
      },
    },
    {
      id: 'map-quick-paint',
      label: 'Map: open paint mode',
      detail: 'Switch the map back to quick paint',
      run: () => {
        gotoFn('/');
        mapViewStore.update((state) => ({ ...state, mode: 'quick-paint', drawingTool: 'select' }));
      },
    },
    ...DESIGN_TOOL_OPTIONS.map((tool) => ({
      id: `map-tool-${tool.id}`,
      label: `Map: ${tool.label} tool`,
      detail: `Set drawing tool to ${tool.label.toLowerCase()} (${tool.shortcut})`,
      run: () => {
        gotoFn('/');
        mapViewStore.update((state) => ({ ...state, mode: 'design-studio', drawingTool: tool.id }));
      },
    })),
    {
      id: 'map-toggle-snap',
      label: 'Map: toggle snapping',
      detail: 'Enable or disable snap guides in design mode (X)',
      run: () => {
        mapViewStore.update((state) => ({ ...state, snapEnabled: !state.snapEnabled }));
      },
    },
    {
      id: 'map-toggle-measure',
      label: 'Map: toggle measure overlay',
      detail: 'Show or hide live dimensions and measurements in design mode (M)',
      run: () => {
        mapViewStore.toggleMeasurements();
      },
    },
  ];
}
