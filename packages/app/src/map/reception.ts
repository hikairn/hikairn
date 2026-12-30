import { COLOR, SIZE, ZOOM } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import type { CoverSource } from "@hikairn/engine/scene";
import { wrap } from "comlink";
import type { ReceptionApi } from "../data/reception.worker.ts";
import type { Networks } from "../networks.ts";
import { shownUpTo } from "./distance.ts";

let worker: ReturnType<typeof start> | undefined;
const start = () => wrap<ReceptionApi>(new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }));
const reception = () => (worker ??= start());

/** Where phones find one of these networks, laid on the ground. It is worked out here, when it is asked for. */
export const receptionOf = (networks: Networks): CoverSource => ({
  color: COLOR.map((value) => value / 255),
  zoom: ZOOM,
  size: SIZE,
  reach: (zoom) => shownUpTo(zoom)?.[1] ?? 0,
  picture: (x, y) => reception().paint(x, y, networks),
});

export const listOperators = (place: LonLat, least: number) => reception().listOperators(place, least);

export const chanceOf = (place: LonLat, networks: Networks) => reception().chance(place, networks);
