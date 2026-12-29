import { analyse, type LonLat, type Mapped, summarise, TrailIndex } from "@rando/engine";
import { expose, transfer } from "comlink";
import { listHikes, loadHike } from "./hikes.ts";
import { relief } from "./relief.ts";
import { rateAlong, rateArea } from "./trails.ts";
import { trailTile } from "./trailTile.ts";

/** Distance between the points compared to get the slope, in metres. */
const SPAN = 10;

/** Work on the relief, kept away from the page so that the map stays smooth. */
const api = {
  rateArea,
  listHikes,

  async trailTile(zoom: number, x: number, y: number) {
    const tile = await trailTile(zoom, x, y);
    return transfer(tile, [tile.buffer]);
  },

  /** Rates a hike quickly for a list, without its exposure. */
  async sketchHike(id: number) {
    const track = await loadHike(id, true);
    return { track, summary: summarise(track) };
  },

  rateHike: (id: number) => loadHike(id, false),

  async rateLine(line: LonLat[]) {
    const trails = new TrailIndex(await rateAlong(line));
    return analyse(line, relief, (_, middle): Mapped | undefined => trails.describe(middle));
  },

  async measure(point: LonLat) {
    const read = (await relief.near([point], SPAN)).around(point);
    const rise = Math.hypot(read(SPAN, 0) - read(-SPAN, 0), read(0, SPAN) - read(0, -SPAN));
    return { altitude: read(0, 0), slope: (Math.atan(rise / (2 * SPAN)) * 180) / Math.PI };
  },
};

export type Api = typeof api;
expose(api);
