import { analyse, climbs, type LonLat, type Mapped, summarise, TrailIndex } from "@hikairn/engine";
import { expose, transfer } from "comlink";
import { listHikes, loadHike } from "./hikes.ts";
import { relief } from "./relief.ts";
import { findLeg, snap } from "./planner.ts";
import { rateAlong, trailLines, type TrailSet } from "./trails.ts";

/** Distance between the points compared to get the slope, in metres. */
const SPAN = 10;

/** Work on the relief, kept away from the page so that the map stays smooth. */
const api = {
  listHikes,
  snap,
  findLeg,

  async trailLines(set: TrailSet, zoom: number, x: number, y: number) {
    const lines = await trailLines(set, zoom, x, y);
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
    return analyse(line, relief, (_, middle): Mapped | undefined => trails.describe(middle));
  },

  /** What a walk climbs and goes down, from the relief rather than from the phone, which is often wrong by tens of metres. */
  async climb(line: LonLat[]) {
    return climbs(line.map((await relief.near(line)).elevation));
  },

  async measure(point: LonLat) {
    const read = (await relief.near([point], SPAN)).around(point);
    const rise = Math.hypot(read(SPAN, 0) - read(-SPAN, 0), read(0, SPAN) - read(0, -SPAN));
    return { altitude: read(0, 0), slope: (Math.atan(rise / (2 * SPAN)) * 180) / Math.PI };
  },
};

export type Api = typeof api;
expose(api);
