import { expose, type Remote, transfer, wrap } from "comlink";
import { once } from "./fetch.ts";
import type { Api as RatingApi } from "./rating.worker.ts";
import { trailLines, type TrailSet } from "./trails.ts";

let rating: Remote<RatingApi>;
/** Tiles of hikes remembered here too, as many tiles of trails lie on the same one. */
const KEPT = 16;
const listHikes = once((x: number, y: number) => rating.listHikes(x, y), KEPT);

/** The trails of the map. There are many to rate, so what the user asks for is worked out elsewhere and never waits for them. */
const api = {
  /** Marked hikes come from the other worker, as each tile should only be asked once. */
  connect(port: MessagePort) {
    rating = wrap<RatingApi>(port);
  },

  async trailLines(set: TrailSet, zoom: number, x: number, y: number) {
    const lines = await trailLines(set, zoom, x, y, listHikes);
    return transfer(lines, [lines.buffer]);
  },
};

export type Api = typeof api;
expose(api);
