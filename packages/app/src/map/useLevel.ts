import type { Map as MapLibre } from "maplibre-gl";
import { useEffect, useState } from "react";
import { useStore } from "../store.ts";
import { reducedMotion } from "./motion.ts";
import { MAX_PITCH, USUAL_PITCH } from "./style.ts";

/** Tilts the map or lays it flat, and tells whether it has no relief. It only loses it once it is seen straight from above, and gets it back before it tilts. */
export function useLevel(map: MapLibre | null) {
  const flat = useStore((state) => state.flat);
  const [level, setLevel] = useState(flat);
  useEffect(() => {
    if (!map || (flat && map.getMaxPitch() === 0)) return;
    if (!flat && level) return setLevel(false);
    const lock = () => {
      map.setMaxPitch(0);
      setLevel(true);
    };
    if (flat) map.once("moveend", lock);
    else if (map.getMaxPitch() === MAX_PITCH) return;
    map.setMaxPitch(MAX_PITCH);
    map.easeTo({ pitch: flat ? 0 : USUAL_PITCH, animate: !reducedMotion() });
    return () => void map.off("moveend", lock);
  }, [map, flat, level]);
  return level;
}
