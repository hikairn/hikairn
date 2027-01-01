import { type LonLat, TILE_SIZE, tileAt } from "@hikairn/engine";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import { FORECAST_ZOOM, type LayerName, valueIn } from "@hikairn/forecast";
import { expose, type Remote, transfer, wrap } from "comlink";
import { loadBuildings } from "./buildings.ts";
import { once } from "./memory.ts";
import { loadStart, loadTile } from "./forecast.ts";
import { loadGround } from "./groundTile.ts";
import { openMap } from "./paint.ts";
import type { Api as RatingApi } from "./rating.worker.ts";
import { PARK_CLASS, PARK_LAYER } from "./sources.ts";
import { thin } from "./saved.ts";
import { linesOf, type Trace, unpack } from "./trace.ts";
import { trailLines, type TrailSet } from "./trails.ts";
import { PARK_TILES_ZOOM } from "../zooms.ts";

let rating: Remote<RatingApi>;
const listHikes = once((x: number, y: number) => rating.listHikes(x, y));

/**
 * Makes all that the map draws of a place from its tiles, away from the page so that the map stays
 * smooth.
 */
const api = {
  /** Marked hikes come from the worker that rates them, as each tile should only be asked once. */
  connect(port: MessagePort) {
    rating = wrap<RatingApi>(port);
  },

  async ground(z: number, x: number, y: number) {
    const ground = await loadGround(z, x, y);
    return ground && transfer(ground, [ground.heights.buffer, ground.water.buffer]);
  },

  /** Where some walks go, each one in parts, without what does not change their shape. */
  outline: (traces: Trace[]) =>
    traces.map((trace) => linesOf(unpack(trace)).map((line) => thin(line))),

  async buildings(x: number, y: number) {
    const shapes = await loadBuildings(x, y);
    return shapes && transfer(shapes, [shapes.corners.buffer, shapes.triangles.buffer]);
  },

  async parks(x: number, y: number) {
    const picture = (await openMap(PARK_TILES_ZOOM, x, y))(
      PARK_LAYER,
      (tags) => tags.class === PARK_CLASS,
      TILE_SIZE,
    );
    return picture && transfer(picture, [picture.buffer]);
  },

  /** What a layer of the forecast says of a tile for a step, for each of its samples. */
  async forecast(layer: LayerName, step: number, z: number, x: number, y: number) {
    const numbers = await loadTile(layer, step, z, x, y);
    return numbers && transfer(numbers, [numbers.buffer]);
  },

  /** What it says of a place, or `null` where nobody knows. */
  async forecastAt(layer: LayerName, step: number, place: LonLat, altitude: number) {
    const { x, y, within } = tileAt(place, FORECAST_ZOOM);
    const numbers = await loadTile(layer, step, FORECAST_ZOOM, x, y);
    return numbers && valueIn(layer, numbers, within, altitude);
  },

  /** Hour when the forecast of one of its finest tiles starts. */
  forecastStart: (layer: LayerName, step: number, x: number, y: number) =>
    loadStart(layer, step, FORECAST_ZOOM, x, y),

  /** The trails of a tile, ready to be drawn, from the relief under them. */
  async trailLines(set: TrailSet, zoom: number, x: number, y: number, under?: ReliefUnder) {
    const lines = await trailLines(set, zoom, x, y, under, listHikes);
    return transfer(lines, [lines.buffer]);
  },
};

export type Api = typeof api;
expose(api);
