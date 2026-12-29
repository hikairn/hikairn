import { heldBy, modulo } from "@hikairn/engine";
import type { VectorTileFeature } from "@mapbox/vector-tile";
import { MAP_TILES_ZOOM } from "./sources.ts";
import { AREA, featuresOf, mapTiles, readLayers } from "./vectorTiles.ts";

/** Surfaces of the base map to paint in a colour. */
export interface Paint {
  layer: string;
  wanted: (tags: VectorTileFeature["properties"]) => boolean;
  colour: string;
}

/** Reads what the base map says of a tile, to paint some of its surfaces. Their colours add up. */
export async function openMap(z: number, x: number, y: number) {
  const held = heldBy({ zoom: z, x, y }, MAP_TILES_ZOOM);
  const layers = await readLayers(await mapTiles(), held.zoom, held.x, held.y);
  /** Tiles like this one across the one that was read, then its place among them. */
  const across = 2 ** (z - held.zoom);
  const [column, row] = [x, y].map((place) => modulo(place, across));

  /** Pixels of a square picture of the tile, or `null` when it holds none of these surfaces. */
  return function paint(paints: Paint[], size: number) {
    const shapes = paints.flatMap(({ layer, wanted, colour }) =>
      featuresOf(layers[layer], AREA).filter(({ properties }) => wanted(properties)).map((feature) => ({ feature, colour })));
    if (!shapes.length) return null;
    const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
    context.globalCompositeOperation = "lighter";
    for (const { feature, colour } of shapes) {
      const scale = (size * across) / feature.extent;
      context.fillStyle = colour;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        for (const point of ring) context.lineTo(point.x * scale - column * size, point.y * scale - row * size);
        context.closePath();
      }
      context.fill("evenodd");
    }
    return new Uint8Array(context.getImageData(0, 0, size, size).data.buffer);
  };
}
