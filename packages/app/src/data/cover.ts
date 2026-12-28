import { loadTrees } from "./trees.ts";
import { mapTiles, readLayers } from "./vectorTiles.ts";

/** Side of the pictures of what covers the ground, in pixels. */
export const COVER_SIZE = 256;
/** Steps of a tree height for each metre, up to 63 m. */
export const HEIGHT_STEPS = 4;
/** Average height of the trees that nobody measured, in metres. */
const USUAL_TREE = 15;

const COVERS = [
  { layer: "water", covers: ({ intermittent }: Record<string, unknown>) => !intermittent, colour: "#f00" },
  { layer: "landcover", covers: ({ class: kind }: Record<string, unknown>) => kind === "wood", colour: "#0f0" },
  { layer: "landcover", covers: ({ class: kind }: Record<string, unknown>) => kind === "ice", colour: "#00f" },
];

/** The same number for the same pixel, from 0 to 1. */
const chance = (i: number) => (Math.imul(i + 1, 2_654_435_761) >>> 16) / 65_536;

/** Pixels of a tile that hold water in red, the height of trees in green and glaciers in blue. */
export async function loadCover(z: number, x: number, y: number) {
  const [layers, trees] = await Promise.all([mapTiles().then((tiles) => readLayers(tiles, z, x, y)), loadTrees(z, x, y, COVER_SIZE)]);
  const context = new OffscreenCanvas(COVER_SIZE, COVER_SIZE).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.globalCompositeOperation = "lighter";
  for (const { layer: name, covers, colour } of COVERS) {
    const layer = layers[name];
    if (!layer) continue;
    context.fillStyle = colour;
    const scale = COVER_SIZE / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      if (feature.type !== 3 || !covers(feature.properties)) continue;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        ring.forEach((point, j) => (j ? context.lineTo(point.x * scale, point.y * scale) : context.moveTo(point.x * scale, point.y * scale)));
        context.closePath();
      }
      context.fill("evenodd");
    }
  }
  const pixels = new Uint8Array(context.getImageData(0, 0, COVER_SIZE, COVER_SIZE).data.buffer);
  for (let i = 0; i < COVER_SIZE * COVER_SIZE; i++) {
    const height = trees ? trees[i] : (pixels[i * 4 + 1] / 255) * USUAL_TREE * (0.6 + 0.8 * chance(i));
    pixels[i * 4 + 1] = Math.min(height * HEIGHT_STEPS, 255);
  }
  return pixels;
}
