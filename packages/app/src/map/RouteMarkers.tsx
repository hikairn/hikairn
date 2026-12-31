import { isSame, type LonLat, rulerAt } from "@hikairn/engine";
import { CornerDownLeft, Flag, Play, Trash2 } from "lucide-react";
import { type Map as MapLibre, Marker } from "maplibre-gl";
import { type ReactNode, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.ts";
import { isPlanning, placesOf } from "../planning.ts";
import { shownOf, useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Flyout } from "../ui/flyout.tsx";
import { PopoverClose } from "../ui/popover.tsx";
import { stopAt } from "./targets.ts";

/** A hike that ends this close to its start is a loop, in meters. */
const LOOP = 50;
/** A disc with room for a finger around it. */
export const PIN =
  "grid p-1.5 [&>span]:grid [&>span]:size-7 [&>span]:place-items-center [&>span]:rounded-full [&>span]:border-2 [&>span]:border-(--paper) [&>span]:bg-(--ink) [&>span]:text-xs [&>span]:font-semibold [&>span]:text-(--paper) [&_svg]:size-3.5";

/** A place on the map. When it can move, `others` attract it. */
export function Pin({
  map,
  at,
  onMove,
  others = [],
  children,
}: {
  map: MapLibre;
  at: LonLat;
  onMove?: (to: LonLat) => Promise<void>;
  others?: LonLat[];
  children: ReactNode;
}) {
  const element = useMemo(() => document.createElement("div"), []);
  useEffect(() => {
    const marker = new Marker({ element, draggable: !!onMove }).setLngLat(at).addTo(map);
    marker.on("drag", () => {
      const near = stopAt(map, map.project(marker.getLngLat()), others);
      if (near) marker.setLngLat(near);
    });
    marker.on("dragend", async () => {
      await onMove?.(marker.getLngLat().toArray());
      // The map only shows where the stop really is, which is the same place when there is no trail
      // where it was dropped.
      marker.setLngLat(at);
    });
    return () => void marker.remove();
  }, [map, at.join(), others.join()]);
  return createPortal(children, element);
}

/**
 * The stops of a route while it is made, which can be moved and removed, or the two ends of what is
 * looked at.
 */
export function RouteMarkers({ map }: { map: MapLibre }) {
  const { t } = useI18n();
  const { route, addStop, moveStop, setStops } = useParts(
    "route",
    "addStop",
    "moveStop",
    "setStops",
  );
  const planning = useStore(isPlanning);
  const points = useStore((state) => shownOf(state)?.track?.points);
  if (planning && route) {
    const { stops } = route;
    const places = placesOf(stops);
    return places.map((stop, i) => (
      <Pin
        key={i}
        map={map}
        at={stop}
        onMove={(to) => moveStop(stop, to)}
        others={places.filter((other) => other !== stop)}
      >
        <Flyout
          label={t.stop(i + 1)}
          align="center"
          className="w-auto gap-0 p-1 [&>button]:justify-start"
          button={
            <button type="button" className={PIN}>
              <span>{i + 1}</span>
            </button>
          }
        >
          {!isSame(stop, stops.at(-1)!) && (
            <PopoverClose asChild>
              <Button variant="ghost" onClick={() => addStop(stop)}>
                <CornerDownLeft />
                {t.comeBack}
              </Button>
            </PopoverClose>
          )}
          <PopoverClose asChild>
            <Button
              variant="ghost"
              onClick={() => setStops(stops.filter((other) => !isSame(other, stop)))}
            >
              <Trash2 />
              {t.removeStop}
            </Button>
          </PopoverClose>
        </Flyout>
      </Pin>
    ));
  }
  if (!points) return null;
  const [start, end] = [points[0], points.at(-1)!].map(([lon, lat]): LonLat => [lon, lat]);
  const loop = rulerAt(start).distance(start, end) < LOOP;
  const ends = [...(loop ? [] : [[t.finish, end, Flag] as const]), [t.start, start, Play] as const];
  return ends.map(([label, at, Icon]) => (
    <Pin key={`${label}/${at}`} map={map} at={at}>
      <div className={PIN} role="img" aria-label={label} title={label}>
        <span>
          <Icon />
        </span>
      </div>
    </Pin>
  ));
}
