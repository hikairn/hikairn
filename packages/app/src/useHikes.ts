import { toTile } from "@hikairn/engine";
import { useEffect } from "react";
import type { Hike } from "./data/hikes.ts";
import { rating } from "./data/rating.ts";
import { HIKE_TILES_KEPT, HIKE_TILES_ZOOM } from "./data/sources.ts";
import { during } from "./loading.ts";
import { HIKE_ZOOM, useParts, useStore } from "./store.ts";

/** Time before asking again for what failed, in milliseconds. */
const RETRY = 5000;

const known = new Map<string, Hike[]>();

/** Joins the parts that a hike has in several tiles. */
function join(tiles: Hike[][]) {
  const hikes = new Map<number, Hike>();
  for (const hike of tiles.flat()) hikes.set(hike.id, { ...hike, lines: [...(hikes.get(hike.id)?.lines ?? []), ...hike.lines] });
  return [...hikes.values()];
}

/** Keeps the hikes of the place that is looked at. Each tile shows as soon as it is there. */
export function useHikes() {
  const { bounds, zoom } = useParts("bounds", "zoom");
  const tiles = bounds && zoom >= HIKE_ZOOM ? tilesOf(bounds) : "";
  useEffect(() => {
    if (!tiles) return;
    const keys = tiles.split(" ");
    let current = true;
    const show = () => {
      const hikeTiles = keys.flatMap((key) => (known.has(key) ? [known.get(key)!] : []));
      const hikes = join(hikeTiles);
      useStore.setState({ hikeTiles, hikes: hikes.length || hikeTiles.length === keys.length ? hikes : null });
    };
    show();
    const load = async (key: string) => {
      if (!current) return;
      const [x, y] = key.split("/").map(Number);
      try {
        known.set(key, await during(rating.listHikes(x, y)));
        if (known.size > HIKE_TILES_KEPT) known.delete(known.keys().next().value!);
        if (!current) return;
        show();
        if (useStore.getState().notice === "hikesFailed") useStore.setState({ notice: null });
      } catch {
        if (current && useStore.getState().list === "nearby") useStore.setState({ notice: "hikesFailed" });
        setTimeout(load, RETRY, key);
      }
    };
    keys.filter((key) => !known.has(key)).forEach(load);
    return () => {
      current = false;
    };
  }, [tiles]);
}

/** Tiles that hold an area, from its centre outwards. */
function tilesOf([west, south, east, north]: [number, number, number, number]) {
  const [left, top] = toTile([west, north], HIKE_TILES_ZOOM);
  const [right, bottom] = toTile([east, south], HIKE_TILES_ZOOM);
  const places: { key: string; away: number }[] = [];
  for (let x = Math.floor(left); x < right; x++) {
    for (let y = Math.floor(top); y < bottom; y++) places.push({ key: `${x}/${y}`, away: Math.hypot(x + 0.5 - (left + right) / 2, y + 0.5 - (top + bottom) / 2) });
  }
  return places.sort((a, b) => a.away - b.away).map(({ key }) => key).join(" ");
}
