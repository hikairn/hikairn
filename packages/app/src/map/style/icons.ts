import type { Map as MapLibre } from "maplibre-gl";
import { INK, PAPER } from "../../colors.ts";
import { CORNER, EDGE, PLACE_ICON, PLACES, placing, SIZE } from "./places.ts";

/** Name of the arrow along a way, and of the signs of its ends. */
export const [ARROW, START, END] = ["way-arrow", "way-start", "way-end"];
/** Their drawings, from Lucide. */
const ENDS: Record<string, string> = {
  [START]: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",
  [END]:
    "M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528",
};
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

/** The sign of an end, on a disc like that of the stops of a route. */
const end = (sign: string) =>
  draw(28, (context) => {
    context.fillStyle = INK;
    context.strokeStyle = PAPER;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(14, 14, 13, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.translate(7, 7);
    context.scale(14 / 24, 14 / 24);
    context.stroke(new Path2D(sign));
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
    const picture = look ? place(look) : ENDS[id] ? end(ENDS[id]) : id === ARROW && arrow();
    if (picture) map.addImage(id, picture, { pixelRatio: SHARP });
  });
}
