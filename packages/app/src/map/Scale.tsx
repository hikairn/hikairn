import { worldMetres } from "@hikairn/engine";
import { worldSize } from "@hikairn/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import { useSyncExternalStore } from "react";
import { useStore } from "../store.ts";
import { measuresOf } from "../units.ts";

/** Widest that the bar gets, in pixels. */
const WIDEST = 100;
/** First digits of the lengths that it shows. */
const ROUND = [5, 3, 2, 1];

/** The longest round length that fits, at the centre of the view. The scale of MapLibre looks for the relief under two points each time the map moves. */
export function Scale({ map }: { map: MapLibre }) {
  const { height, distance } = measuresOf(useStore((state) => state.units));
  const metres = useSyncExternalStore(
    (changed) => {
      map.on("move", changed);
      return () => void map.off("move", changed);
    },
    () => (WIDEST * worldMetres(map.getCenter().lat)) / worldSize(map.getZoom()),
  );
  const { unit, size } = metres < distance.size ? height : distance;
  const most = metres / size;
  const power = 10 ** Math.floor(Math.log10(most));
  const length = power * ROUND.find((digit) => digit * power <= most)!;
  // Its room stays the same, so that nothing around it moves.
  return (
    <div className="flex justify-end" style={{ width: WIDEST }}>
      <div className="maplibregl-ctrl-scale" style={{ width: Math.round((WIDEST * length) / most) }}>{`${length}\u00a0${unit}`}</div>
    </div>
  );
}
