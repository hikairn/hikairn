import { heldBy, partOf } from "@hikairn/engine";
import type { VectorTileFeature } from "@mapbox/vector-tile";
import { AREA, featuresOf, mapTiles, readLayers } from "./vectorTiles.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

/** Surfaces of the base map to paint in a color. */
export interface Paint {
  layer: string;
  wanted: (tags: VectorTileFeature["properties"]) => boolean;
  color: string;
}

/** Reads what the base map says of a tile, to paint some of its surfaces. Their colors add up. */
export async function openMap(z: number, x: number, y: number) {
  const held = heldBy({ zoom: z, x, y }, MAP_TILES_ZOOM);
  const layers = await readLayers(await mapTiles(), held.zoom, held.x, held.y);
  const [left, top, across] = partOf({ zoom: z, x, y }, held);

  /** Pixels of a square picture of the tile, or `null` when it holds none of these surfaces. */
  return function paint(paints: Paint[], size: number) {
    const shapes = paints.flatMap(({ layer, wanted, color }) =>
      featuresOf(layers[layer], AREA).filter(({ properties }) => wanted(properties)).map((feature) => ({ feature, color })));
    if (!shapes.length) return null;
    const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
    context.globalCompositeOperation = "lighter";
    for (const { feature, color } of shapes) {
      const at = (place: number, from: number) => ((place / feature.extent - from) / across) * size;
      context.fillStyle = color;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        for (const point of ring) context.lineTo(at(point.x, left), at(point.y, top));
        context.closePath();
      }
      context.fill("evenodd");
    }
    return new Uint8Array(context.getImageData(0, 0, size, size).data.buffer);
  };
}
