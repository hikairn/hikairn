import type { LonLat } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { useEffect } from "react";
import { useParts } from "../store.ts";
import { cursorFeature, showOverlay, wayFeature } from "./overlay.ts";
import type { TrailLayer } from "./trails/TrailLayer.ts";

const NONE: LonLat[][] = [];

/** Shows the route, the hikes and what was walked, as they change. */
export function useTrails(map: MapLibre | null, trails: TrailLayer) {
  const { colour, stops, hikeTiles, pointed, selection, preview, cursor, list, outing } = useParts(
    "colour", "stops", "hikeTiles", "pointed", "selection", "preview", "cursor", "list", "outing",
  );
  useEffect(() => trails.setColour(colour), [trails, colour]);

  const track = selection?.track ?? preview ?? undefined;
  const lines = selection?.lines ?? NONE;
  useEffect(() => trails.setTrack(track, lines), [trails, track, lines]);
  useEffect(() => showOverlay(map, "way", wayFeature(selection?.track)), [map, selection]);
  useEffect(() => showOverlay(map, "cursor", cursorFeature(track, cursor)), [map, track, cursor]);

  // Beside the one that is open too, as another can be chosen.
  const outlined = (list === "nearby" || !!selection) && !stops.length;
  useEffect(() => trails.setHikes(outlined ? hikeTiles : []), [trails, hikeTiles, outlined]);
  useEffect(() => trails.setPointed(pointed), [trails, pointed]);
  useEffect(() => trails.setWalked(outing?.parts.map((part) => part.map(({ at }) => at)) ?? []), [trails, outing]);
}
