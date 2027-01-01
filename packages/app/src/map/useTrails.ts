import type { LonLat } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect } from "react";
import { isPlanning } from "../planning.ts";
import { useParts, useStore } from "../store.ts";
import { cursorFeature, showOverlay, endsOf, wayFeature } from "./overlay.ts";
import type { TrailLayer } from "./trails/TrailLayer.ts";

const NONE: LonLat[][] = [];

/** Shows the route, the hikes and what was walked, as they change. */
export function useTrails(map: MapLibre | null, trails: TrailLayer) {
  const {
    color,
    hidden,
    route,
    hikeTiles,
    pointed,
    selection,
    preview,
    cursor,
    kept,
    list,
    outing,
    walks,
    walk,
  } = useParts(
    "color",
    "hidden",
    "route",
    "hikeTiles",
    "pointed",
    "selection",
    "preview",
    "cursor",
    "kept",
    "list",
    "outing",
    "walks",
    "walk",
  );
  useEffect(() => trails.setColor(color, hidden), [trails, color, hidden]);

  // What is pointed at in a list hides the route for a while.
  const way = selection ? selection.track : preview ? undefined : route?.track;
  const track = way ?? preview ?? undefined;
  const lines = selection?.lines ?? NONE;
  useEffect(() => trails.setTrack(track, lines, kept), [trails, track, lines, kept]);
  useEffect(() => showOverlay(map, "way", wayFeature(way)), [map, way]);
  useEffect(() => showOverlay(map, "cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  // Beside the one that is open too, as another can be chosen.
  const outlined = list === "nearby" || !!selection;
  useEffect(() => trails.setHikes(outlined ? hikeTiles : []), [trails, hikeTiles, outlined]);
  useEffect(() => trails.setPointed(pointed), [trails, pointed]);
  useEffect(() => {
    const linesOf = (isIn: (id: string) => boolean) =>
      walks.flatMap(({ hike, parts }) => (isIn(hike.id) ? parts : []));
    if (outing) trails.setWalked(outing.parts.map((part) => part.map(({ at }) => at)));
    else
      trails.setWalked(
        linesOf((id) => !walk || id === walk),
        linesOf((id) => !!walk && id !== walk),
      );
  }, [trails, outing, walks, walk]);

  const planning = useStore(isPlanning);
  const shown = (selection ?? route)?.track;
  useEffect(() => {
    const ways = shown ? [shown.points] : walks.map(({ parts }) => parts.flat());
    showOverlay(map, "ends", endsOf(planning ? [] : ways));
  }, [map, shown, walks, planning]);
}
