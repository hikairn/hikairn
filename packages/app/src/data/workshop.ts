import type { GroundSource } from "@hikairn/engine/scene/source";
import { createEndpoint, transfer, wrap } from "comlink";
import { rating } from "./rating.ts";
import type { Api } from "./workshop.worker.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

/**
 * Makes all that is drawn of a place. Alone, it keeps in memory the relief that the scene, the
 * names and the trails all read.
 */
export const workshop = wrap<Api>(
  new Worker(new URL("./workshop.worker.ts", import.meta.url), { type: "module" }),
);
rating[createEndpoint]().then((port) => workshop.connect(transfer(port, [port])));

/** All that the scene asks about the world. */
export const groundSource: GroundSource = {
  ground: (z, x, y) => workshop.ground(z, x, y),
  buildingsZoom: MAP_TILES_ZOOM,
  buildings: (x, y) => workshop.buildings(x, y),
};
