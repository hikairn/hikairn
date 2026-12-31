import type { Map as MapLibre, PaddingOptions } from "maplibre-gl";
import type { RefObject } from "react";

/** Buttons in one block, which look like those of MapLibre. */
export const BLOCK = "maplibregl-ctrl maplibregl-ctrl-group";

/**
 * Places of the screen that the map fills, or has to know about. The screen lays them out with
 * everything else.
 */
export interface Cells {
  /** The buttons of the map. */
  tools: RefObject<HTMLDivElement | null>;
  /** The scale and the credits. */
  credits: RefObject<HTMLDivElement | null>;
  /** What nothing covers. */
  view: RefObject<HTMLDivElement | null>;
  /** Holds what is open, which goes over the view on phones. */
  panel: RefObject<HTMLDivElement | null>;
}

/**
 * Space that the rest of the screen takes on each side of the map, in pixels. What is open never
 * counts for more than half of the view.
 */
export function clearance(
  map: MapLibre,
  { view, panel }: Cells,
  around = 0,
): Required<PaddingOptions> {
  const whole = map.getContainer().getBoundingClientRect();
  const free = view.current!.getBoundingClientRect();
  const open = panel.current!.firstElementChild?.getBoundingClientRect();
  const bottom =
    open && open.right > free.left
      ? Math.min(free.bottom, Math.max(open.top, (free.top + free.bottom) / 2))
      : free.bottom;
  return {
    top: free.top - whole.top + around,
    right: whole.right - free.right + around,
    bottom: whole.bottom - bottom + around,
    left: free.left - whole.left + around,
  };
}
