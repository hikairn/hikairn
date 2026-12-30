import type { LonLat } from "@hikairn/engine";
import type { GroundSource, ReliefUnder } from "@hikairn/engine/scene/source";
import { createEndpoint, transfer, wrap } from "comlink";
import { rating } from "./rating.ts";
import type { TrailSet } from "./trails.ts";
import type { Api } from "./workshop.worker.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

/** Makes all that is drawn of a place. Alone, it keeps in memory the relief that the scene, the names and the trails all read. */
const worker = wrap<Api>(new Worker(new URL("./workshop.worker.ts", import.meta.url), { type: "module" }));
rating[createEndpoint]().then((port) => worker.connect(transfer(port, [port])));

/** All that the scene asks about the world. */
export const groundSource: GroundSource = {
  ground: (z, x, y) => worker.ground(z, x, y),
  buildingsZoom: MAP_TILES_ZOOM,
  buildings: (x, y) => worker.buildings(x, y),
};

/** The picture that holds the relief of a tile, as its service gives it. */
export const reliefPicture = (z: number, x: number, y: number) => worker.reliefPicture(z, x, y);

/** The snow of a tile on a day, for each of its samples. */
export const snowTile = (day: number, z: number, x: number, y: number) => worker.snow(day, z, x, y);

/** Depth of the snow at a place on a day, in meters, or `null` where nobody knows. */
export const snowDepth = (day: number, place: LonLat, altitude: number) => worker.snowDepth(day, place, altitude);

/** The trails of a tile, ready to be drawn, from the relief under them. */
export const trailLines = (set: TrailSet, z: number, x: number, y: number, under?: ReliefUnder) => worker.trailLines(set, z, x, y, under);
