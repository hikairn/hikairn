import { heldBy, partOf } from "@hikairn/engine";
import { pixels } from "@hikairn/pixels";
import type { VectorTileFeature } from "@mapbox/vector-tile";
import { AREA, featuresOf, mapTiles, readLayers } from "./vectorTiles.ts";
import { MAP_TILES_ZOOM } from "../zooms.ts";

type Tags = VectorTileFeature["properties"];

/** Reads what the base map says of a tile, to paint some of its surfaces. */
export async function openMap(z: number, x: number, y: number) {
  const held = heldBy({ zoom: z, x, y }, MAP_TILES_ZOOM);
  const [{ readRed }, layers] = await Promise.all([pixels, mapTiles().then((tiles) => readLayers(tiles, held.zoom, held.x, held.y))]);
  const [left, top, across] = partOf({ zoom: z, x, y }, held);

  /** How much of each pixel of a square picture these surfaces cover, up to 255, or `null` when the tile holds none. */
  return function paint(layer: string, wanted: (tags: Tags) => boolean, size: number) {
    const shapes = featuresOf(layers[layer], AREA).filter(({ properties }) => wanted(properties));
    if (!shapes.length) return null;
    const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
    context.fillStyle = "#fff";
    for (const feature of shapes) {
      const at = (place: number, from: number) => ((place / feature.extent - from) / across) * size;
      context.beginPath();
      for (const ring of feature.loadGeometry()) {
        for (const point of ring) context.lineTo(at(point.x, left), at(point.y, top));
        context.closePath();
      }
      context.fill("evenodd");
    }
    return readRed(new Uint8Array(context.getImageData(0, 0, size, size).data.buffer));
  };
}
