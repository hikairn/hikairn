import type { LonLat } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect } from "react";
import { useParts } from "../store.ts";
import { cursorFeature, showOverlay, startsOf, wayFeature } from "./overlay.ts";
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
    list,
    outing,
    walks,
  } = useParts(
    "color",
    "hidden",
    "route",
    "hikeTiles",
    "pointed",
    "selection",
    "preview",
    "cursor",
    "list",
    "outing",
    "walks",
  );
  useEffect(() => trails.setColor(color, hidden), [trails, color, hidden]);

  // What is pointed at in a list hides the route for a while.
  const way = selection ? selection.track : preview ? undefined : route?.track;
  const track = way ?? preview ?? undefined;
  const lines = selection?.lines ?? NONE;
  useEffect(() => trails.setTrack(track, lines), [trails, track, lines]);
  useEffect(() => showOverlay(map, "way", wayFeature(way)), [map, way]);
  useEffect(() => showOverlay(map, "cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  // Beside the one that is open too, as another can be chosen.
  const outlined = list === "nearby" || !!selection;
  useEffect(() => trails.setHikes(outlined ? hikeTiles : []), [trails, hikeTiles, outlined]);
  useEffect(() => trails.setPointed(pointed), [trails, pointed]);
  useEffect(
    () =>
      trails.setWalked(
        outing?.parts.map((part) => part.map(({ at }) => at)) ??
          walks.flatMap(({ parts }) => parts),
      ),
    [trails, outing, walks],
  );
  useEffect(() => showOverlay(map, "starts", startsOf(walks)), [map, walks]);
}
