import type { VectorTileFeature } from "@mapbox/vector-tile";
import { mapTiles, readLayers } from "./vectorTiles.ts";

/** Finest tiles of the base map. Any place smaller than that is a part of one. */
const FINEST = 14;

/** Surfaces of the base map to paint in a colour. */
export interface Paint {
  layer: string;
  wanted: (tags: VectorTileFeature["properties"]) => boolean;
  colour: string;
}

/** Reads what the base map says of a tile, to paint some of its surfaces. Their colours add up. */
export async function openMap(z: number, x: number, y: number) {
  const up = Math.max(z - FINEST, 0);
  const layers = await readLayers(await mapTiles(), z - up, x >> up, y >> up);
  const [column, row] = [x, y].map((place) => place & (2 ** up - 1));

  /** Pixels of a square picture of the tile, or `null` when it holds none of these surfaces. */
  return function paint(paints: Paint[], size: number) {
    const shapes = paints.flatMap(({ layer: name, wanted, colour }) => {
      const layer = layers[name];
      const features = Array.from({ length: layer?.length ?? 0 }, (_, i) => layer.feature(i));
      return features.filter(({ type, properties }) => type === 3 && wanted(properties)).map((feature) => ({ feature, colour }));
    });
    if (!shapes.length) return null;
    const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
    context.globalCompositeOperation = "lighter";
    for (const { feature, colour } of shapes) {
      const scale = (size * 2 ** up) / feature.extent;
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
