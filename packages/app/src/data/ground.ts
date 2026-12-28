import { wrap } from "comlink";
import type { GroundApi } from "./ground.worker.ts";

/** Reads the ground in the background, for any place in the world. */
export const groundData = wrap<GroundApi>(new Worker(new URL("./ground.worker.ts", import.meta.url), { type: "module" }));
