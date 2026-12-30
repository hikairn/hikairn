import { heldBy, type LonLat, toTile } from "@hikairn/engine";
import type { GroundSource } from "@hikairn/engine/scene/source";
import { FINEST } from "@hikairn/snow";
import { createEndpoint, transfer, wrap } from "comlink";
import { rating } from "./rating.ts";
import type { TrailSet } from "./trails.ts";
import type { Api } from "./workshop.worker.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

/** Workers that share the map. Each one more takes time from the page on a phone, and more than this hardly gain anything on a computer. */
const WORKERS = 2;
const workers = Array.from({ length: WORKERS }, () => wrap<Api>(new Worker(new URL("./workshop.worker.ts", import.meta.url), { type: "module" })));
for (const worker of workers) rating[createEndpoint]().then((port) => worker.connect(transfer(port, [port])));

/** Tiles across a block that goes to the same worker, as trails also look at the relief beside them. */
const BLOCK = 4;

/** The one that makes all that is drawn of a place. It remembers its last tiles, so each one is only read once, whoever needs it. */
function makerOf(z: number, x: number, y: number) {
  const held = heldBy({ zoom: z, x, y }, MAP_TILES_ZOOM);
  return workers[(held.zoom + Math.floor(held.x / BLOCK) + Math.floor(held.y / BLOCK)) % WORKERS];
}

/** All that the scene asks about the world. */
export const groundSource: GroundSource = {
  ground: (z, x, y) => makerOf(z, x, y).ground(z, x, y),
  buildingsZoom: MAP_TILES_ZOOM,
  buildings: (x, y) => makerOf(MAP_TILES_ZOOM, x, y).buildings(x, y),
};

/** The picture that holds the relief of a tile, as its service gives it. */
export const reliefPicture = (z: number, x: number, y: number) => makerOf(z, x, y).reliefPicture(z, x, y);

/** The snow of a tile on a day, for each of its samples. */
export const snowTile = (day: number, z: number, x: number, y: number) => makerOf(z, x, y).snow(day, z, x, y);

/** Depth of the snow at a place on a day, in meters, or `null` where nobody knows. Its worker is the one that draws it. */
export const snowDepth = (day: number, place: LonLat, altitude: number) =>
  makerOf(FINEST, ...(toTile(place, FINEST).map(Math.floor) as [number, number])).snowDepth(day, place, altitude);

/** The trails of a tile, ready to be drawn. */
export const trailLines = (set: TrailSet, z: number, x: number, y: number) => makerOf(z, x, y).trailLines(set, z, x, y);
