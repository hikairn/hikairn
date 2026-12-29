import type { LonLat } from "@hikairn/engine";
import CheapRuler from "cheap-ruler";
import { Flag, Play, Trash2 } from "lucide-react";
import { type Map as MapLibre, Marker } from "maplibre-gl";
import { type ReactNode, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { useParts } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx";

/** A hike that ends this close to its start is a loop, in metres. */
const LOOP = 50;
/** A disc with room for a finger around it. */
const PIN = "grid p-1.5 [&>span]:grid [&>span]:size-7 [&>span]:place-items-center [&>span]:rounded-full [&>span]:border-2 [&>span]:border-white [&>span]:bg-[#1c1e1d] [&>span]:text-xs [&>span]:font-semibold [&>span]:text-white [&_svg]:size-3.5";

function Pin({ map, at, onMove, children }: { map: MapLibre; at: LonLat; onMove?: (to: LonLat) => Promise<void>; children: ReactNode }) {
  const element = useMemo(() => document.createElement("div"), []);
  useEffect(() => {
    const marker = new Marker({ element, draggable: !!onMove }).setLngLat(at).addTo(map);
    marker.on("dragend", async () => {
      await onMove?.(marker.getLngLat().toArray());
      // The map only shows where the stop really is, which is the same place when there is no trail where it was dropped.
      marker.setLngLat(at);
    });
    return () => void marker.remove();
  }, [map, at]);
  return createPortal(children, element);
}

/** The stops of a route being made, which can be moved and removed, or the two ends of a hike. */
export function RouteMarkers({ map }: { map: MapLibre }) {
  const { t } = useI18n();
  const { stops, selection, moveStop, removeStop } = useParts("stops", "selection", "moveStop", "removeStop");
  if (stops.length) {
    // The way back goes through stops that already have their number.
    const places = stops.filter((stop, i) => stops.findIndex((other) => other.join() === stop.join()) === i);
    return places.map((stop, i) => (
      <Pin key={i} map={map} at={stop} onMove={(to) => moveStop(stop, to)}>
        <Popover>
          <PopoverTrigger className={PIN} aria-label={t.stop(i + 1)} title={t.stop(i + 1)}><span>{i + 1}</span></PopoverTrigger>
          <PopoverContent align="center" className="w-auto p-1" aria-label={t.stop(i + 1)}>
            <Button variant="ghost" onClick={() => removeStop(stop)}><Trash2 />{t.removeStop}</Button>
          </PopoverContent>
        </Popover>
      </Pin>
    ));
  }
  const points = selection?.track.points;
  if (!points) return null;
  const [start, end] = [points[0], points.at(-1)!].map(([lon, lat]): LonLat => [lon, lat]);
  const loop = new CheapRuler(start[1], "meters").distance(start, end) < LOOP;
  return (
    <>
      {!loop && <Pin key={`end/${end}`} map={map} at={end}><div className={PIN} role="img" aria-label={t.finish} title={t.finish}><span><Flag /></span></div></Pin>}
      <Pin key={`start/${start}`} map={map} at={start}><div className={PIN} role="img" aria-label={t.start} title={t.start}><span><Play /></span></div></Pin>
    </>
  );
}
