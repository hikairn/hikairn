import { SIZE, ZOOM } from "@hikairn/coverage";
import type { LonLat } from "@hikairn/engine";
import { type CoverSource, toRgb } from "@hikairn/engine/scene";
import { wrap } from "comlink";
import { RECEPTION_COLOR } from "../colors.ts";
import type { ReceptionApi } from "../data/reception.worker.ts";
import type { Networks } from "../networks.ts";
import { shownAt } from "./fading.ts";

let worker: ReturnType<typeof start> | undefined;
const start = () =>
  wrap<ReceptionApi>(
    new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }),
  );
const reception = () => (worker ??= start());

/**
 * Where phones find one of these networks, laid on the ground. It is worked out here, when it is
 * asked for.
 */
export const receptionOf = (networks: Networks): CoverSource => ({
  turn: "reception",
  shownAt,
  inside: 0.28,
  color: toRgb(RECEPTION_COLOR),
  zoom: ZOOM,
  size: SIZE,
  picture: (x, y) => reception().paint(x, y, networks),
});

export const listOperators = (place: LonLat, least: number) =>
  reception().listOperators(place, least);

export const chanceOf = (place: LonLat, networks: Networks) => reception().chance(place, networks);
