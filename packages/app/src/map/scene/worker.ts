import { wrap } from "comlink";
import type { GroundApi } from "../../data/ground.ts";

export const worker = wrap<GroundApi>(new Worker(new URL("../../data/ground.ts", import.meta.url), { type: "module" }));
