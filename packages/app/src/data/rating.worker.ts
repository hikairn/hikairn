import { analyzeLong, BESIDE, climbs, degrees, type LonLat, summarize } from "@hikairn/engine";
import { expose } from "comlink";
import { listHikes, loadHike } from "./hikes.ts";
import { relief } from "./relief.ts";
import { describeTrail, findLeg, trailsNear, wayNear } from "./planner.ts";

/** Distance between the points compared to get the slope, in meters. */
const SPAN = 10;

/** Work on the relief, kept away from the page so that the map stays smooth. */
const api = {
  listHikes,
  describeTrail,
  wayNear,
  findLeg,

  /** Rates a hike quickly, without its exposure, or gives `null` when it has no line. */
  async sketchHike(id: number) {
    const track = await loadHike(id, true);
    return track && { track, summary: summarize(track) };
  },

  rateHike: (id: number) => loadHike(id, false),

  rateLine: (line: LonLat[]) =>
    analyzeLong(line, relief, async (part) => {
      const trails = await trailsNear(part, BESIDE);
      return (_, middle) => trails.describe(middle);
    }),

  /**
   * What a walk climbs, from the relief. The altitude of the phone is often wrong by tens of
   * meters.
   */
  async climb(line: LonLat[]) {
    return climbs(line.map((await relief.near(line)).elevation)).ascent;
  },

  async measure(point: LonLat) {
    const read = (await relief.near([point], SPAN)).around(point);
    const rise = Math.hypot(read(SPAN, 0) - read(-SPAN, 0), read(0, SPAN) - read(0, -SPAN));
    return { altitude: read(0, 0), slope: degrees(Math.atan(rise / (2 * SPAN))) };
  },
};

export type Api = typeof api;
expose(api);
