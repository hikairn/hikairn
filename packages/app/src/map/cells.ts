import type { Map as MapLibre, PaddingOptions } from "maplibre-gl";
import type { RefObject } from "react";
import { useStore } from "../store.ts";

/** Share of the height of a phone that what opens takes, for the map to keep the rest. */
const SHARE = 0.45;
/** The same for a style, then in pixels. */
export const OPENS = `${SHARE * 100}dvh`;
export const opensAt = () => SHARE * innerHeight;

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
  /** What nothing covers, except the panel on phones. */
  view: RefObject<HTMLDivElement | null>;
  /** What is open, which goes over the view on phones. */
  panel: RefObject<HTMLElement | null>;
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
  const open = panel.current?.getBoundingClientRect();
  const { panelHeight } = useStore.getState();
  const bottom =
    open && open.right > free.left
      ? Math.min(free.bottom, open.bottom - Math.min(panelHeight, opensAt()))
      : free.bottom;
  return {
    top: free.top - whole.top + around,
    right: whole.right - free.right + around,
    bottom: whole.bottom - bottom + around,
    left: free.left - whole.left + around,
  };
}
