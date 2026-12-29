import { type Bounds, type Place, toTile } from "@hikairn/engine";
import { Tiles } from "@hikairn/engine/scene";
import { useEffect } from "react";
import type { Hike } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";
import { HIKE_TILES_KEPT, HIKE_TILES_ZOOM } from "./data/sources.ts";
import { during } from "./loading.ts";
import { TRAIL_ZOOM } from "./map/zooms.ts";
import { useParts, useStore } from "./store.ts";

const tiles = new Tiles<Hike[]>({
  // The worker already paces what it asks from the service.
  atOnce: Infinity,
  room: HIKE_TILES_KEPT,
  load: ({ x, y }) => during(rating.listHikes(x, y)),
  ready: show,
});
/** Tiles that are looked at. */
let seen: Place[] = [];

/** Joins the parts that a hike has in several tiles. */
function join(tiles: Hike[][]) {
  const hikes = new Map<number, Hike>();
  for (const hike of tiles.flat()) hikes.set(hike.id, { ...hike, lines: [...(hikes.get(hike.id)?.lines ?? []), ...hike.lines] });
  return [...hikes.values()];
}

/** Tells the app what is known so far. From far away, the last hikes stay. */
function show() {
  if (!seen.length) return;
  const hikeTiles = tiles.inView;
  const hikes = join(hikeTiles);
  useStore.setState({ hikeTiles, hikes: hikes.length || hikeTiles.length === seen.length ? hikes : null });
  const { list, notice } = useStore.getState();
  if (tiles.failing && list === "nearby") useStore.setState({ notice: "hikesFailed" });
  else if (!tiles.failing && notice === "hikesFailed") useStore.setState({ notice: null });
}

/** Tiles that hold an area, from its centre outwards. */
function tilesOf([west, south, east, north]: Bounds) {
  const [left, top] = toTile([west, north], HIKE_TILES_ZOOM);
  const [right, bottom] = toTile([east, south], HIKE_TILES_ZOOM);
  const away = ({ x, y }: Place) => Math.hypot(x + 0.5 - (left + right) / 2, y + 0.5 - (top + bottom) / 2);
  const places: Place[] = [];
  for (let x = Math.floor(left); x < right; x++) for (let y = Math.floor(top); y < bottom; y++) places.push({ zoom: HIKE_TILES_ZOOM, x, y });
  return places.sort((a, b) => away(a) - away(b));
}

const keyOf = (places: Place[]) => places.map(({ x, y }) => `${x}/${y}`).join();

/** Keeps the hikes of the place that is looked at. Each tile shows as soon as it is there. */
export function useHikes() {
  const { bounds, zoom } = useParts("bounds", "zoom");
  const close = zoom >= TRAIL_ZOOM;
  useEffect(() => {
    const places = bounds && close ? tilesOf(bounds) : [];
    if (keyOf(places) === keyOf(seen)) return;
    seen = places;
    tiles.want(places);
    show();
  }, [bounds, close]);
}
