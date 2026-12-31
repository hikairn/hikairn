import type { Map as MapLibre } from "maplibre-gl";
import { INK, PAPER } from "../colors.ts";

/** Icons that those of the map lack, or have small and gray. */
export const [ARROW, VIEWPOINT] = ["way-arrow", "viewpoint"];
/** The line of each one in a square, whose sides are of so many pixels, for screens with two of them per point. */
const SIZE = 32;
const LINES: Record<string, { path: string; ink: string; edge: string }> = {
  [ARROW]: { path: "M12 8L20 16L12 24", ink: PAPER, edge: INK },
  // As on the maps of most countries: rays from where one stands.
  [VIEWPOINT]: { path: "M16 18V6M10 19L3 11M22 19L29 11M16 25V25.1", ink: INK, edge: PAPER },
};

/** Draws them when a style asks for them, as each one comes without the pictures of the last. */
export function drawIcons(map: MapLibre) {
  map.setMissingStyleImageResolver((id) => {
    if (!(id in LINES)) return;
    const { path, ink, edge } = LINES[id];
    const context = new OffscreenCanvas(SIZE, SIZE).getContext("2d")!;
    context.lineCap = context.lineJoin = "round";
    for (const [color, width] of [[edge, 11], [ink, 5]] as const) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.stroke(new Path2D(path));
    }
    map.addImage(id, context.getImageData(0, 0, SIZE, SIZE), { pixelRatio: 2 });
  });
}
