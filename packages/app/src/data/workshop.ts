import type { LonLat } from "@hikairn/engine";
import type { GroundSource, ReliefUnder } from "@hikairn/engine/scene/source";
import type { LayerName } from "@hikairn/forecast";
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

/** What a layer of the forecast says of a tile for a step, for each of its samples. */
export const forecastTile = (layer: LayerName, step: number, z: number, x: number, y: number) => worker.forecast(layer, step, z, x, y);

/** What it says of a place, or `null` where nobody knows. */
export const forecastAt = (layer: LayerName, step: number, place: LonLat, altitude: number) => worker.forecastAt(layer, step, place, altitude);

/** Hour when the forecast of one of its finest tiles starts. */
export const forecastStart = (layer: LayerName, step: number, x: number, y: number) => worker.forecastStart(layer, step, x, y);

/** The trails of a tile, ready to be drawn, from the relief under them. */
export const trailLines = (set: TrailSet, z: number, x: number, y: number, under?: ReliefUnder) => worker.trailLines(set, z, x, y, under);
