import { wrap } from "comlink";
import PQueue from "p-queue";
import type { Api } from "./rating.worker.ts";

/**
 * Ratings that the user asks for, for any place in the world. They have a worker of their own, so
 * as never to wait for the map.
 */
export const rating = wrap<Api>(
  new Worker(new URL("./rating.worker.ts", import.meta.url), { type: "module" }),
);

/**
 * All that it asks of the service of marked hikes, which volunteers run: never more at once than
 * the connections that a browser opens to it. The hike that is opened goes first, then the tiles in
 * view, then what a list shows.
 */
export const hikeQueue = new PQueue({ concurrency: 6 });
export const LISTED = -1000;
let opened = 0;
/** For a hike that is opened, before those that were opened earlier. */
export const askFirst = <T>(work: () => Promise<T>) => hikeQueue.add(work, { priority: ++opened });
