import { expose, transfer } from "comlink";
import { drawLight } from "./light.ts";

/** Works out the light on the relief, away from the page and from the graphics card. */
const api = {
  async light(z: number, x: number, y: number, moment: number | null) {
    const picture = await drawLight(z, x, y, moment);
    return picture && transfer(picture, [picture]);
  },
};

export type LightApi = typeof api;
expose(api);
