import { expose, transfer } from "comlink";
import { loadBuildings } from "./buildings.ts";
import { loadCover, loadGround } from "./cover.ts";
import { loadSoil } from "./soil.ts";

/** Reads what the light needs to know of the ground, away from the page so that the map stays smooth. */
const api = {
  async heights(z: number, x: number, y: number) {
    const heights = await loadGround(z, x, y);
    return heights && transfer(heights, [heights.buffer]);
  },
  async soil(z: number, x: number, y: number) {
    const colours = await loadSoil(z, x, y);
    return transfer(colours, [colours.buffer]);
  },
  async cover(z: number, x: number, y: number, trees: Uint8Array | null) {
    const cover = await loadCover(z, x, y, trees);
    return transfer(cover, [cover.buffer]);
  },
  async buildings(x: number, y: number) {
    const shapes = await loadBuildings(x, y);
    return shapes && transfer(shapes, [shapes.corners.buffer, shapes.triangles.buffer]);
  },
};

export type GroundApi = typeof api;
expose(api);
