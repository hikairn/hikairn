import { cn } from "cn";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useEffect, useState } from "react";
import { useI18n } from "../i18n.ts";
import { useStore } from "../store.ts";
import { type Target, targetAt, titleOf, walkAt } from "./targets.ts";
import type { TrailLayer } from "./trails/TrailLayer.ts";

/** Names that are written, at most. */
const NAMED = 5;

/** Shows what a touch would hold on to: its exact point, its name, and the hikes that pass there. */
export function MapPointer({ map, trails }: { map: MapLibre; trails: TrailLayer }) {
  const { t, locale } = useI18n();
  const [found, setFound] = useState<(Target & { x: number; y: number }) | null>(null);

  useEffect(() => {
    let waiting = 0;
    const show = (target: Target | null) => {
      map.getCanvas().style.cursor = target ? "pointer" : "";
      setFound(target && { ...target, ...map.project(target.at) });
      useStore.getState().point(target?.hikes ?? []);
    };
    const leave = () => {
      cancelAnimationFrame(waiting);
      show(null);
    };
    const move = ({ point }: MapMouseEvent) => {
      cancelAnimationFrame(waiting);
      // The ground under the pointer takes long to find, so it waits for the map to rest.
      waiting = requestAnimationFrame(() => {
        if (map.isMoving()) return;
        const state = useStore.getState();
        const walk = walkAt(map, point, state.walks);
        if ((walk?.id ?? null) !== state.walk) useStore.setState({ walk: walk?.id ?? null });
        show(walk ? null : targetAt(map, point, trails, state, locale));
        if (walk) map.getCanvas().style.cursor = "pointer";
      });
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
  }, [map, trails, locale]);

  if (!found) return null;
  const { place, stop } = found;
  const more = found.hikes.length - NAMED;
  return (
    <div className="pointer-events-none absolute z-1" style={{ left: found.x, top: found.y }}>
      <span
        className={cn(
          "absolute -translate-1/2 rounded-full border-3 border-foreground",
          stop ? "size-10" : "size-4 bg-background",
        )}
      />
      {(stop || place || found.hikes.length > 0) && (
        <ul className="floating absolute top-4 left-4 w-max max-w-72 px-3 py-2">
          {stop && <li>{t.comeBack}</li>}
          {place && <li className="truncate font-semibold">{titleOf(place, t)}</li>}
          {found.hikes.slice(0, NAMED).map(({ id, name }) => (
            <li key={id} className="truncate">
              {name}
            </li>
          ))}
          {more > 0 && <li className="text-muted-foreground">+{more}</li>}
        </ul>
      )}
    </div>
  );
}
