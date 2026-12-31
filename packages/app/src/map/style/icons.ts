import type { Map as MapLibre } from "maplibre-gl";
import { INK, PAPER } from "../../colors.ts";
import { type Drawing, PLACE_ICON, PLACES } from "./places.ts";

/** Name of the arrow along a way. */
export const ARROW = "way-arrow";
/** Pixels for each point of the screen, as the densest ones have two or more. */
const SHARP = 2;
/** Sides of the pictures, in points: an arrow, a disc with its edge, then what is drawn on it. */
const [ARROW_SIZE, DISC, DRAWN] = [16, 24, 14];
/** Side of the square that drawings are made in. */
const GRID = 24;

/** The shapes of a drawing as one path. */
function pathOf(drawing: Drawing) {
  const whole = new Path2D();
  for (const [shape, about] of drawing) {
    const at = (name: string) => Number(about[name] ?? 0);
    const part = new Path2D(shape === "path" ? about.d : undefined);
    if (shape === "circle") part.arc(at("cx"), at("cy"), at("r"), 0, 2 * Math.PI);
    if (shape === "rect") part.roundRect(at("x"), at("y"), at("width"), at("height"), at("rx"));
    if (shape === "line") {
      part.moveTo(at("x1"), at("y1"));
      part.lineTo(at("x2"), at("y2"));
    }
    whole.addPath(part);
  }
  return whole;
}

function draw(size: number, paint: (context: OffscreenCanvasRenderingContext2D) => void) {
  const context = new OffscreenCanvas(size * SHARP, size * SHARP).getContext("2d")!;
  context.scale(SHARP, SHARP);
  context.lineCap = context.lineJoin = "round";
  paint(context);
  return context.getImageData(0, 0, size * SHARP, size * SHARP);
}

const arrow = () => draw(ARROW_SIZE, (context) => {
  for (const [color, width] of [[INK, 5.5], [PAPER, 2.5]] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke(new Path2D("M6 4L10 8L6 12"));
  }
});

/** A white drawing on a disc of a color, with a white edge for any ground. */
const place = ({ drawing, color }: (typeof PLACES)[string]) => draw(DISC, (context) => {
  for (const [fill, radius] of [[PAPER, DISC / 2], [color, DISC / 2 - 1.5]] as const) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(DISC / 2, DISC / 2, radius, 0, 2 * Math.PI);
    context.fill();
  }
  context.translate((DISC - DRAWN) / 2, (DISC - DRAWN) / 2);
  context.scale(DRAWN / GRID, DRAWN / GRID);
  context.strokeStyle = PAPER;
  context.lineWidth = 2.8;
  context.stroke(pathOf(drawing));
});

/** Draws our pictures when a style asks for them, as each one comes without those of the last. */
export function drawIcons(map: MapLibre) {
  map.setMissingStyleImageResolver((id) => {
    const look = id.startsWith(PLACE_ICON) && PLACES[id.slice(PLACE_ICON.length)];
    if (id === ARROW || look) map.addImage(id, look ? place(look) : arrow(), { pixelRatio: SHARP });
  });
}
