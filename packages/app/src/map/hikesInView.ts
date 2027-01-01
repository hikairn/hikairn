import type { Place } from "@hikairn/engine";
import { Tiles } from "@hikairn/engine/scene";
import type { Hike } from "../data/hikes.ts";
import { hikeQueue, rating } from "../data/rating.ts";
import { during } from "../loading.ts";
import { walkOf } from "../open.ts";
import { tellLate, useStore } from "../store.ts";
import { hikeTilesOf } from "../zooms.ts";

/** Tiles of hikes that the page keeps. */
const KEPT = 256;

const tiles = new Tiles<Hike[]>({
  // A tile that is left behind before its turn is never asked for.
  turn: hikeQueue,
  room: KEPT,
  load: ({ x, y }) => during(rating.listHikes(x, y)),
  ready: show,
});
/** Tiles where the map shows trails, then those of the hikes that are asked for there. */
let [shown, seen]: Place[][] = [[], []];
/** Hikes only matter to who looks at their list. Nothing is asked of them otherwise, nor shown. */
const wanted = (state = useStore.getState()) => state.list === "nearby" && !walkOf(state);

/** Joins the parts that a hike has in several tiles. */
function join(tiles: Hike[][]) {
  const hikes = new Map<number, Hike>();
  for (const hike of tiles.flat())
    hikes.set(hike.id, { ...hike, lines: [...(hikes.get(hike.id)?.lines ?? []), ...hike.lines] });
  return [...hikes.values()];
}

/** Tells the app what is known so far. From far away, the last hikes stay. */
function show() {
  tellLate(wanted, tiles.failing);
  if (!wanted()) return useStore.setState({ hikeTiles: [], hikes: null });
  if (!seen.length) return;
  const hikeTiles = tiles.inView;
  const hikes = join(hikeTiles);
  useStore.setState({
    hikeTiles,
    hikes: hikes.length || hikeTiles.length === seen.length ? hikes : null,
  });
}

const keyOf = (places: Place[]) => places.map(({ x, y }) => `${x}/${y}`).join();

/** Whether all the hikes of a tile of the map are known. */
export const hasHikes = (tile: Place) =>
  wanted() && hikeTilesOf(tile).every((place) => tiles.get(place) !== undefined);

/**
 * Keeps the hikes of the tiles where the map shows trails, the closest ones first. Each tile shows
 * as soon as it is there.
 */
export function lookAt(places: Place[]) {
  shown = places;
  ask();
}
function ask() {
  const places = new Map(shown.flatMap(hikeTilesOf).map((place) => [keyOf([place]), place]));
  const next = wanted() ? [...places.values()] : [];
  if (keyOf(next) === keyOf(seen)) return;
  seen = next;
  tiles.want(seen);
  show();
}
useStore.subscribe((state, before) => {
  if (wanted(state) === wanted(before)) return;
  ask();
  // From far away, nothing was asked for, and what is known must go too.
  show();
});
