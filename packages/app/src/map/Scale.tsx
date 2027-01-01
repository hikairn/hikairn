import { worldMeters } from "@hikairn/engine";
import { worldSize } from "@hikairn/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import { useSyncExternalStore } from "react";
import { useStore } from "../store.ts";
import { measuresOf, type Units } from "../units.ts";

/** Widest that the bar gets, in pixels. It gets half as wide, where `1000 km` has to fit. */
const WIDEST = 120;
/** First digits of the lengths that it shows. */
const ROUND = [5, 3, 2, 1];

/** The longest round length that fits, with its unit, then its part of the bar. */
function lengthAt(map: MapLibre, units: Units) {
  const { height, distance } = measuresOf(units);
  const meters = (WIDEST * worldMeters(map.getCenter().lat)) / worldSize(map.getZoom());
  const { unit, size } = meters < distance.size ? height : distance;
  const most = meters / size;
  const power = 10 ** Math.floor(Math.log10(most));
  const length = power * ROUND.find((digit) => digit * power <= most)!;
  return [`${length}\u00a0${unit}`, Math.round((WIDEST * length) / most)] as const;
}

/**
 * The scale at the center of the view. The scale of MapLibre looks for the relief under two points
 * each time the map moves.
 */
export function Scale({ map }: { map: MapLibre }) {
  const units = useStore((state) => state.units);
  // As text, so that nothing is drawn again while it stays the same.
  const shown = useSyncExternalStore(
    (changed) => {
      map.on("move", changed);
      return () => void map.off("move", changed);
    },
    () => lengthAt(map, units).join("|"),
  );
  const [length, width] = shown.split("|");
  // Its room stays the same, so that nothing around it moves.
  return (
    <div className="flex justify-end" style={{ width: WIDEST }}>
      <div className="maplibregl-ctrl-scale" style={{ width: +width }}>
        {length}
      </div>
    </div>
  );
}
