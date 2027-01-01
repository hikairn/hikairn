import type { Map as MapLibre, PaddingOptions } from "maplibre-gl";
import type { RefObject } from "react";

/** Share of the room under the search that a panel takes on phones, to be read along with the map. */
export const BESIDE_MAP = 0.45;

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
  /** What nothing covers, except a panel on phones. */
  view: RefObject<HTMLDivElement | null>;
  /** Holds what is open, which goes over the view on phones. */
  panel: RefObject<HTMLDivElement | null>;
}

/**
 * Space that the rest of the screen takes on each side of the map, in pixels. What is shown on the
 * map, listed, or held by a movement goes by what it leaves. A panel that covers the whole map only
 * counts for its usual height, so that the map stays where it was for when it is seen again.
 */
export function clearance(
  map: MapLibre,
  { view, panel }: Cells,
  around = 0,
): Required<PaddingOptions> {
  const whole = map.getContainer().getBoundingClientRect();
  const free = view.current!.getBoundingClientRect();
  const room = panel.current!.getBoundingClientRect();
  const open = panel.current!.lastElementChild?.getBoundingClientRect();
  const bottom =
    open && open.right > free.left
      ? Math.min(free.bottom, Math.max(open.top, room.bottom - BESIDE_MAP * room.height))
      : free.bottom;
  return {
    top: free.top - whole.top + around,
    right: whole.right - free.right + around,
    bottom: whole.bottom - bottom + around,
    left: free.left - whole.left + around,
  };
}
