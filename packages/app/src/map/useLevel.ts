import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { useStore } from "../store.ts";

/** Furthest that the map tilts, in degrees. */
export const MAX_PITCH = 78;
/** Its tilt in relief when it is asked for. */
const USUAL_PITCH = 60;

/**
 * Tilts the map or lays it flat, and tells whether it has no relief. It only loses it once it is
 * seen straight from above, and gets it back before it tilts.
 */
export function useLevel(map: MapLibre | null) {
  const flat = useStore((state) => state.flat);
  const [level, setLevel] = useState(flat);
  useEffect(() => void map?.setMaxPitch(level ? 0 : MAX_PITCH), [map, level]);
  /** What the map was last asked for. */
  const asked = useRef(flat);
  useEffect(() => {
    if (!map) return;
    if (!flat && level) return setLevel(false);
    if (asked.current === flat) return setLevel(flat);
    asked.current = flat;
    // The end of the move before must not count as the end of this one.
    map.stop();
    const lock = () => setLevel(true);
    if (flat) map.once("moveend", lock);
    map.easeTo({ pitch: flat ? 0 : USUAL_PITCH });
    return () => void map.off("moveend", lock);
  }, [map, flat, level]);
  return level;
}
