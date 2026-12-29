import { createEndpoint, transfer, wrap } from "comlink";
import type { Api } from "./rating.worker.ts";
import type { Api as TrailsApi } from "./trails.worker.ts";

/** Ratings computed in the background, for any place in the world. */
export const rating = wrap<Api>(new Worker(new URL("./rating.worker.ts", import.meta.url), { type: "module" }));

/** The same for the trails that the map draws. */
export const mapTrails = wrap<TrailsApi>(new Worker(new URL("./trails.worker.ts", import.meta.url), { type: "module" }));
rating[createEndpoint]().then((port) => mapTrails.connect(transfer(port, [port])));
