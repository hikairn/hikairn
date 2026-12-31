import type { Map as MapLibre } from "maplibre-gl";
import { INK, PAPER } from "../../colors.ts";
import { CORNER, EDGE, PLACE_ICON, PLACES, placing, SIZE } from "./places.ts";

/** Name of the arrow along a way. */
export const ARROW = "way-arrow";
/** Pixels for each point of the screen, as the densest ones have two or more. */
const SHARP = 2;
function draw(size: number, paint: (context: OffscreenCanvasRenderingContext2D) => void) {
  const side = size * SHARP;
  const context = new OffscreenCanvas(side, side).getContext("2d")!;
  context.scale(SHARP, SHARP);
  context.lineCap = context.lineJoin = "round";
  paint(context);
  return context.getImageData(0, 0, side, side);
}

const arrow = () =>
  draw(16, (context) => {
    for (const [color, width] of [
      [INK, 5.5],
      [PAPER, 2.5],
    ] as const) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.stroke(new Path2D("M6 4L10 8L6 12"));
    }
  });

/** A sign with a white edge, to be read on any ground. */
const place = (look: (typeof PLACES)[string]) =>
  draw(SIZE + 2 * EDGE, (context) => {
    const { sign, color, plate } = look;
    const { inset, scale } = placing(look);
    context.translate(EDGE, EDGE);
    const fill = (shape: Path2D, paint: string, edge = 0) => {
      context.fillStyle = context.strokeStyle = paint;
      context.lineWidth = 2 * edge;
      if (edge) context.stroke(shape);
      context.fill(shape);
    };
    if (plate) {
      const square = new Path2D();
      square.roundRect(0, 0, SIZE, SIZE, CORNER);
      fill(square, PAPER, EDGE);
      fill(square, color);
    }
    context.translate(inset, inset);
    context.scale(scale, scale);
    const drawing = new Path2D(sign);
    if (!plate) fill(drawing, PAPER, EDGE / scale);
    fill(drawing, plate ? PAPER : color);
  });

/** Draws our pictures when a style asks for them, as each one comes without those of the last. */
export function drawIcons(map: MapLibre) {
  map.setMissingStyleImageResolver((id) => {
    const look = id.startsWith(PLACE_ICON) && PLACES[id.slice(PLACE_ICON.length)];
    if (id === ARROW || look) map.addImage(id, look ? place(look) : arrow(), { pixelRatio: SHARP });
  });
}
