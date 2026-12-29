import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useState } from "react";
import type { Hike } from "../data/hikes.ts";
import { useStore } from "../store.ts";
import { hikesAt } from "./area.ts";

/** Names that are written, at most. */
const NAMED = 5;

/** Shows the hikes that pass under the pointer, on the map and by their names beside it. */
export function HikePointer({ map }: { map: MapLibre }) {
  const hikes = useStore((state) => state.hikes);
  const [found, setFound] = useState<{ hikes: Hike[]; x: number; y: number } | null>(null);

  useEffect(() => {
    let waiting = 0;
    const show = (hikes: Hike[], x = 0, y = 0) => {
      map.getCanvas().style.cursor = hikes.length ? "pointer" : "";
      setFound(hikes.length ? { hikes, x, y } : null);
      useStore.getState().point(hikes);
    };
    const leave = () => {
      cancelAnimationFrame(waiting);
      show([]);
    };
    const move = ({ point }: MapMouseEvent) => {
      cancelAnimationFrame(waiting);
      // The ground under the pointer takes long to find, so it waits for the map to rest.
      waiting = requestAnimationFrame(() => { if (!map.isMoving()) show(hikesAt(map, hikes ?? [], point), point.x, point.y); });
    };
    map.on("mousemove", move);
    map.on("mouseout", leave);
    map.on("movestart", leave);
    return () => {
      map.off("mousemove", move);
      map.off("mouseout", leave);
      map.off("movestart", leave);
      leave();
    };
  }, [map, hikes]);

  if (!found) return null;
  const more = found.hikes.length - NAMED;
  return (
    <ul className="floating pointer-events-none absolute z-1 max-w-72 translate-x-4 translate-y-4 px-3 py-2" style={{ left: found.x, top: found.y }}>
      {found.hikes.slice(0, NAMED).map(({ id, name }) => <li key={id} className="truncate">{name}</li>)}
      {more > 0 && <li className="text-muted-foreground">+{more}</li>}
    </ul>
  );
}
