import { mapTiles, readLayers } from "./vectorTiles.ts";

/** Side of the pictures of what covers the ground, in pixels. */
export const COVER_SIZE = 256;

const COVERS = [
  { layer: "water", covers: ({ intermittent }: Record<string, unknown>) => !intermittent, colour: "#f00" },
  { layer: "landcover", covers: ({ class: kind }: Record<string, unknown>) => kind === "wood", colour: "#0f0" },
  { layer: "landcover", covers: ({ class: kind }: Record<string, unknown>) => kind === "ice", colour: "#00f" },
];

/** Pixels of a tile that hold water in red, woods in green and glaciers in blue. */
export async function loadCover(z: number, x: number, y: number) {
  const layers = await readLayers(await mapTiles(), z, x, y);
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
  return new Uint8Array(context.getImageData(0, 0, COVER_SIZE, COVER_SIZE).data.buffer);
}
