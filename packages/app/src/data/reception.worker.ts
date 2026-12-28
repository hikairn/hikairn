import { fromTile, REACH, RECEPTION, receptionOn, TILE_SIZE, worldMetres } from "@rando/engine";
import { expose, transfer } from "comlink";
import { loadAntennas } from "./antennas.ts";
import { once } from "./fetch.ts";
import { loadHeights } from "./relief.ts";

/** Pixels across a picture. Antennas are not placed any better than that. */
const SIZE = TILE_SIZE / 2;
/** What is around a tile serves its neighbours too. */
const KEPT = 40;
const antennasOf = once(loadAntennas, KEPT);
const heightsOf = once(async (z: number, x: number, y: number) => {
  const fine = await loadHeights(z, x, y, { priority: "low" });
  // Open sea has no tile, and is at 0.
  return Float32Array.from({ length: fine ? SIZE * SIZE : 0 }, (_, i) => fine![(Math.floor(i / SIZE) * TILE_SIZE + (i % SIZE)) * 2]);
}, KEPT);

const api = {
  /** Picture of the reception in a tile, each level in its own colour, given from the best to the weakest as red, green, blue and opacity. */
  async draw(z: number, x: number, y: number, colours: readonly (readonly number[])[]) {
    const metres = worldMetres(fromTile([x, y + 0.5], z)[1]) / 2 ** z / SIZE;
    // As many tiles all around as antennas can reach.
    const rings = Math.ceil(REACH / metres / SIZE);
    const across = 2 * rings + 1;
    const side = across * SIZE;
    const heights = new Float32Array(side * side);
    const antennas: [number, number][] = [];
    await Promise.all(Array.from({ length: across * across }, async (_, i) => {
      const [aside, below] = [i % across, Math.floor(i / across)];
      const [column, row] = [(x + aside - rings + 2 ** z) % 2 ** z, y + below - rings];
      if (row < 0 || row >= 2 ** z) return;
      const [tile, places] = await Promise.all([heightsOf(z, column, row), antennasOf(z, column, row)]);
      for (let line = 0; line < tile.length / SIZE; line++) heights.set(tile.subarray(line * SIZE, (line + 1) * SIZE), (below * SIZE + line) * side + aside * SIZE);
      for (const [left, top] of places) antennas.push([aside * SIZE + left / 2, below * SIZE + top / 2]);
    }));
    const pixels = new ImageData(SIZE, SIZE);
    receptionOn({ heights, side, metres }, antennas, SIZE).forEach((level, i) => {
      const colour = colours[RECEPTION.findIndex(({ signal }) => level >= signal)];
      if (colour) pixels.data.set(colour, i * 4);
    });
    const picture = await createImageBitmap(pixels);
    return transfer(picture, [picture]);
  },
};

export type ReceptionApi = typeof api;
expose(api);
