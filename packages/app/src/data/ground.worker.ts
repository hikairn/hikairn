import { expose, transfer } from "comlink";
import { loadBuildings } from "./buildings.ts";
import { loadGround } from "./groundTile.ts";

/** Reads what the light needs to know of the ground, away from the page so that the map stays smooth. */
const api = {
  async ground(z: number, x: number, y: number) {
    const ground = await loadGround(z, x, y);
    return ground && transfer(ground, [ground.heights.buffer, ground.water.buffer]);
  },
  async buildings(x: number, y: number) {
    const shapes = await loadBuildings(x, y);
    return shapes && transfer(shapes, [shapes.corners.buffer, shapes.triangles.buffer]);
  },
};

export type GroundApi = typeof api;
expose(api);
