import { wrap } from "comlink";
import type { Api } from "./rating.worker.ts";

/** Ratings computed in the background, for any place in the world. */
export const rating = wrap<Api>(new Worker(new URL("./rating.worker.ts", import.meta.url), { type: "module" }));
