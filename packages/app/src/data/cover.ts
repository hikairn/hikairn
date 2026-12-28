import { fromTile, TILE_SIZE } from "@rando/engine";
import type { VectorTile } from "@mapbox/vector-tile";
import { loadHeights } from "./relief.ts";
import { loadTrees } from "./trees.ts";
import { mapTiles, readLayers } from "./vectorTiles.ts";

/** Side of the pictures of what covers the ground, in pixels. */
export const COVER_SIZE = 256;
/** Steps of a tree height for each metre, up to 63 m. */
export const HEIGHT_STEPS = 4;
/** Average height of the trees that nobody measured, in metres. */
const USUAL_TREE = 15;

type Tags = Record<string, unknown>;
interface Cover {
  layer: string;
  covers: (tags: Tags) => boolean;
  colour: string;
}
const landcover = (wanted: string, colour: string): Cover => ({ layer: "landcover", covers: ({ class: kind }) => kind === wanted, colour });
const COVERS = [{ layer: "water", covers: ({ intermittent }: Tags) => !intermittent, colour: "#f00" }, landcover("wood", "#0f0"), landcover("ice", "#00f")];
const ROCK = [landcover("rock", "#fff")];

/** Altitude in metres above which no tree lives, whatever the climate: 4700 m up to 30 degrees from the equator, then lower towards the poles. */
const treeLine = (latitude: number) => 4700 - 110 * Math.max(Math.abs(latitude) - 30, 0);

/** The same number for the same pixel, from 0 to 1. */
const chance = (i: number) => (Math.imul(i + 1, 2_654_435_761) >>> 16) / 65_536;

/** Paints what the map says of a tile, and gives its pixels. */
function paint(layers: VectorTile["layers"], covers: Cover[]) {
  const context = new OffscreenCanvas(COVER_SIZE, COVER_SIZE).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.globalCompositeOperation = "lighter";
  for (const { layer: name, covers: wanted, colour } of covers) {
    const layer = layers[name];
    if (!layer) continue;
    context.fillStyle = colour;
    const scale = COVER_SIZE / layer.extent;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      if (feature.type !== 3 || !wanted(feature.properties)) continue;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        ring.forEach((point, j) => (j ? context.lineTo(point.x * scale, point.y * scale) : context.moveTo(point.x * scale, point.y * scale)));
        context.closePath();
      }
      context.fill("evenodd");
    }
  }
  return new Uint8Array(context.getImageData(0, 0, COVER_SIZE, COVER_SIZE).data.buffer);
}

/** Pixels of a tile that hold water in red, the height of trees in green and glaciers in blue. Trees take longer to come, so they can be left out. */
export async function loadCover(z: number, x: number, y: number, withTrees: boolean) {
  const layers = await readLayers(await mapTiles(), z, x, y);
  const pixels = paint(layers, COVERS);
  if (!withTrees) {
    for (let i = 1; i < pixels.length; i += 4) pixels[i] = 0;
    return pixels;
  }
  const [trees, relief] = await Promise.all([loadTrees(z, x, y, COVER_SIZE), loadHeights(z, x, y)]);
  const rock = paint(layers, ROCK);
  const step = TILE_SIZE / COVER_SIZE;
  for (let row = 0; row < COVER_SIZE; row++) {
    const highest = treeLine(fromTile([x, y + row / COVER_SIZE], z)[1]);
    for (let column = 0; column < COVER_SIZE; column++) {
      const i = row * COVER_SIZE + column;
      const [water, wood, ice] = pixels.subarray(i * 4, i * 4 + 3);
      const height = trees ? trees[i] : (wood / 255) * USUAL_TREE * (0.6 + 0.8 * chance(i));
      // Seen from space, a shadow on snow or on rock looks like a tree.
      const lives = !relief || relief[(row * TILE_SIZE + column) * step] < highest;
      pixels[i * 4 + 1] = lives ? Math.min(height * HEIGHT_STEPS * (1 - Math.max(water, ice, rock[i * 4]) / 255), 255) : 0;
    }
  }
  return pixels;
}
