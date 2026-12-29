import { COLOUR, SIZE, ZOOM } from "@hikairn/coverage";
import type { CoverSource } from "@hikairn/engine/scene";
import { wrap } from "comlink";
import type { ReceptionApi } from "../data/reception.worker.ts";
import { workedOutUpTo } from "./distance.ts";

let worker: ReturnType<typeof start> | undefined;
const start = () => wrap<ReceptionApi>(new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }));

/** Where phones find a network, laid on the ground. It is worked out here, when it is asked for. */
export const receptionCover: CoverSource = {
  colour: COLOUR.map((value) => value / 255),
  zoom: ZOOM,
  size: SIZE,
  reach: workedOutUpTo,
  picture: (x, y) => (worker ??= start()).paint(x, y),
};
