import { analyse, type LonLat, type Mapped, summarise, TrailIndex } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import { expose, transfer } from "comlink";
import { loadHike } from "./hikes.ts";
import { relief } from "./relief.ts";
import { rateAlong, rateArea, trailLines } from "./trails.ts";

/** Distance between the points compared to get the slope, in metres. */
const SPAN = 10;

/** Work on the relief, kept away from the page so that the map stays smooth. */
const api = {
  rateArea,

  async trailLines(zoom: number, x: number, y: number, rated: boolean) {
    const lines = await trailLines(zoom, x, y, rated);
    return transfer(lines, [lines.buffer]);
  },

  /** Rates a hike quickly for a list, without its exposure. */
  async sketchHike(id: number) {
    const track = await loadHike(id, true);
    return { track, summary: summarise(track) };
  },

  rateHike: (id: number) => loadHike(id, false),

  async rateLine(line: LonLat[]) {
    const trails = new TrailIndex(await rateAlong(line));
    const { track } = await analyse(line, relief, (_, middle): Mapped | undefined => trails.describe(middle));
    return track;
  },

  async measure(point: LonLat) {
    await relief.prepare([point], SPAN);
    const ruler = new CheapRuler(point[1], "meters");
    const read = (east: number, north: number) => relief.elevation(ruler.offset(point, east, north));
    const rise = Math.hypot(read(SPAN, 0) - read(-SPAN, 0), read(0, SPAN) - read(0, -SPAN));
    return { altitude: relief.elevation(point), slope: (Math.atan(rise / (2 * SPAN)) * 180) / Math.PI };
  },
};

export type Api = typeof api;
expose(api);
