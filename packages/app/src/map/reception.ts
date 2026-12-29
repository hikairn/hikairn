import { COLOUR, SIZE, ZOOM } from "@hikairn/coverage";
import { type LonLat, toTile } from "@hikairn/engine";
import type { CoverSource } from "@hikairn/engine/scene";
import { wrap } from "comlink";
import type { ReceptionApi } from "../data/reception.worker.ts";
import type { Networks } from "../networks.ts";
import { workedOutUpTo } from "./distance.ts";

let worker: ReturnType<typeof start> | undefined;
const start = () => wrap<ReceptionApi>(new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }));
const reception = () => (worker ??= start());

/** Where phones find one of these networks, laid on the ground. It is worked out here, when it is asked for. */
export const receptionOf = (networks: Networks): CoverSource => ({
  colour: COLOUR.map((value) => value / 255),
  zoom: ZOOM,
  size: SIZE,
  reach: workedOutUpTo,
  picture: (x, y) => reception().paint(x, y, networks),
});

/** The picture that holds a place. */
export const pictureOf = (place: LonLat) => toTile(place, ZOOM).map(Math.floor) as [x: number, y: number];
export const listOperators = (x: number, y: number) => reception().listOperators(x, y);
