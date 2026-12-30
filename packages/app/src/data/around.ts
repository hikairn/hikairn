import type { Place } from "@hikairn/engine";
import { Tiles } from "@hikairn/engine/scene";
import type { Hike } from "./hikes.ts";
import { rating } from "./rating.ts";
import { during } from "../loading.ts";
import { useStore } from "../store.ts";
import { hikeTilesOf } from "../zooms.ts";

/** Tiles of hikes that the page keeps. */
const KEPT = 256;

const tiles = new Tiles<Hike[]>({
  // The worker already paces what it asks from the service.
  atOnce: Infinity,
  room: KEPT,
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

const keyOf = (places: Place[]) => places.map(({ x, y }) => `${x}/${y}`).join();

/** Whether all the hikes of a tile of the map are known. */
export const hasHikes = (tile: Place) => hikeTilesOf(tile).every((place) => tiles.get(place) !== undefined);

/** Keeps the hikes of the tiles where the map shows trails, the closest ones first. Each tile shows as soon as it is there. */
export function lookAt(shown: Place[]) {
  const places = [...new Map(shown.flatMap(hikeTilesOf).map((place) => [keyOf([place]), place])).values()];
  if (keyOf(places) === keyOf(seen)) return;
  seen = places;
  tiles.want(places);
  show();
}
