import { wrap } from "comlink";
import type { Api } from "./rating.worker.ts";

/** Ratings that the user asks for, for any place in the world. They have a worker of their own, so as never to wait for the map. */
export const rating = wrap<Api>(new Worker(new URL("./rating.worker.ts", import.meta.url), { type: "module" }));
