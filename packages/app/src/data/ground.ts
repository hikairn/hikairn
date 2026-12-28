import { TILE_SIZE } from "@rando/engine";
import { expose, transfer } from "comlink";
import contour from "maplibre-contour";
import { loadHeights } from "./heights.ts";

/** Heights between two thin lines, then between two thick ones, in metres, for each zoom. */
const CONTOURS: Record<number, number[]> = { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] };
const CONTOUR_RELIEF = { minzoom: 11, maxzoom: 13 };
const ANSWER_TIME = 10_000;

const notFound = () => Object.assign(new Error("No relief here"), { status: 404 });

const contours = new contour.LocalDemManager({
  ...CONTOUR_RELIEF, demUrlPattern: "{z}/{x}/{y}", encoding: "terrarium", cacheSize: 100, sparse: true, timeoutMs: ANSWER_TIME,
});
contours.fetchAndParseTile = (z, x, y, abortController) =>
  contours.parsedCache.get([z, x, y].join("/"), async () => {
    const data = await loadHeights(z, x, y);
    if (!data) throw notFound();
    return { width: TILE_SIZE, height: TILE_SIZE, data };
  }, abortController);

/** Prepares what the map shows as its ground, away from the page so that it stays smooth. */
const api = {
  /** Heights as a picture in the Terrarium format, the one MapLibre reads, or nothing where a coarser one is the finest there is. */
  async relief(z: number, x: number, y: number) {
    const heights = await loadHeights(z, x, y);
    if (!heights) return null;
    const context = new OffscreenCanvas(TILE_SIZE, TILE_SIZE).getContext("2d")!;
    const picture = context.createImageData(TILE_SIZE, TILE_SIZE);
    const pixels = new DataView(picture.data.buffer);
    // Red counts 256 m, green 1 m and blue 1/256 m, from 32,768 m under the sea. The last byte is the opacity.
    heights.forEach((height, i) => pixels.setUint32(i * 4, Math.round((height + 32_768) * 256) * 256 + 255));
    context.putImageData(picture, 0, 0);
    const image = context.canvas.transferToImageBitmap();
    return transfer(image, [image]);
  },

  async contours(z: number, x: number, y: number) {
    const { arrayBuffer } = await contours.fetchContourTile(z, x, y, { levels: CONTOURS[z] }, new AbortController());
    // The library keeps its own copy.
    const lines = arrayBuffer.slice(0);
    return transfer(lines, [lines]);
  },
};

export type GroundApi = typeof api;
expose(api);
