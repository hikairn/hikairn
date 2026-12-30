import { type LonLat, toTile } from "@hikairn/engine";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import { depthIn, FINEST } from "@hikairn/snow";
import { expose, type Remote, transfer, wrap } from "comlink";
import { loadBuildings } from "./buildings.ts";
import { findBitmap, once } from "./fetch.ts";
import { loadGround } from "./groundTile.ts";
import type { Api as RatingApi } from "./rating.worker.ts";
import { loadSnow } from "./snow.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";
import { trailLines, type TrailSet } from "./trails.ts";

let rating: Remote<RatingApi>;
const listHikes = once((x: number, y: number) => rating.listHikes(x, y));

/** Makes all that the map draws of a place from its tiles, away from the page so that the map stays smooth. */
const api = {
  /** Marked hikes come from the worker that rates them, as each tile should only be asked once. */
  connect(port: MessagePort) {
    rating = wrap<RatingApi>(port);
  },

  async ground(z: number, x: number, y: number) {
    const ground = await loadGround(z, x, y);
    return ground && transfer(ground, [ground.heights.buffer, ground.water.buffer]);
  },

  async reliefPicture(z: number, x: number, y: number) {
    // Its colors are heights, which must stay exact.
    const picture = await findBitmap(tileUrl(RELIEF_TILES, z, x, y), { colorSpaceConversion: "none" });
    return picture && transfer(picture, [picture]);
  },

  async buildings(x: number, y: number) {
    const shapes = await loadBuildings(x, y);
    return shapes && transfer(shapes, [shapes.corners.buffer, shapes.triangles.buffer]);
  },

  async snow(day: number, z: number, x: number, y: number) {
    const numbers = await loadSnow(day, z, x, y);
    return numbers && transfer(numbers, [numbers.buffer]);
  },

  async snowDepth(day: number, place: LonLat, altitude: number) {
    const [across, down] = toTile(place, FINEST);
    const [x, y] = [Math.floor(across), Math.floor(down)];
    const numbers = await loadSnow(day, FINEST, x, y);
    return numbers && depthIn(numbers, [across - x, down - y], altitude);
  },

  async trailLines(set: TrailSet, zoom: number, x: number, y: number, under?: ReliefUnder) {
    const lines = await trailLines(set, zoom, x, y, under, listHikes);
    return transfer(lines, [lines.buffer]);
  },
};

export type Api = typeof api;
expose(api);
