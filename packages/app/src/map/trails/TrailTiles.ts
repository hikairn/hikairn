import { clamp, fromTile, heldBy, type LonLat, modulo, type Place, quartersOf, toTile, worldMetres } from "@hikairn/engine";
import { Tiles } from "@hikairn/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import { POINT_SIZE } from "../../data/lines.ts";
import { mapTrails } from "../../data/rating.ts";
import { TRAIL_TILES_ZOOM } from "../../data/sources.ts";
import type { TrailSet } from "../../data/trails.ts";
import { FIRST_ZOOM } from "../zooms.ts";
import { type Drawn, type Shape, type TrailShapes, WHOLE } from "./TrailShapes.ts";

/** Tiles loaded at the same time. */
const ASKED = 8;

/** The trails of a tile. */
interface Trails {
  shape: Shape;
  /** Its points, to find the one that is pointed at. */
  points: Float32Array;
}
/** The same in their place. */
export interface DrawnTrails extends Drawn {
  points: Float32Array;
}
/** How far a tile starts, or nothing where it is out of view. */
type Distance = (tile: Place) => number | null;

/** Chooses and loads the trails of the view. */
export class TrailTiles {
  private map: MapLibre;
  /** The trails as they are mapped, and those that already have their ratings. */
  private mapped: Tiles<Trails>;
  private rated: Tiles<Trails>;
  /** Closed ways, and the parts of marked hikes that no trail covers. */
  private others: Tiles<Trails>[];

  constructor(map: MapLibre, shapes: TrailShapes) {
    this.map = map;
    [this.mapped, this.rated, ...this.others] = (["mapped", "rated", "closed", "hikes"] satisfies TrailSet[]).map((set) => new Tiles<Trails>({
      atOnce: ASKED,
      load: async ({ zoom, x, y }) => {
        const points = await mapTrails.trailLines(set, zoom, x, y);
        return { points, shape: { data: points, buffers: [], count: 0 } };
      },
      free: ({ shape }) => shapes.free(shape),
      ready: () => map.triggerRepaint(),
    }));
  }

  /** Restrict the search on the ground, then measure the distance on the screen. */
  nearest(drawn: DrawnTrails[], place: LonLat, within: number, pointer: { x: number; y: number }, radius: number): LonLat | null {
    const reach = within / worldMetres(place[1]);
    let found: LonLat | null = null;
    for (const { zoom, x, y, clip, points } of drawn) {
      const [px, py] = toTile(place, zoom);
      const left = px - x, top = py - y, margin = reach * 2 ** zoom;
      if (Math.max(-left, left - 1, -top, top - 1) > margin) continue;
      for (let from = 0; from + POINT_SIZE < points.length; from += POINT_SIZE) {
        const to = from + POINT_SIZE;
        if (points[from + 2] < 0 || points[from + 2] !== points[to + 2]) continue;
        const ax = points[from], ay = points[from + 1], bx = points[to], by = points[to + 1];
        if (left < Math.min(ax, bx) - margin || left > Math.max(ax, bx) + margin ||
            top < Math.min(ay, by) - margin || top > Math.max(ay, by) + margin) continue;
        const a = this.map.project(fromTile([x + ax, y + ay], zoom));
        const b = this.map.project(fromTile([x + bx, y + by], zoom));
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = clamp(((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / (dx * dx + dy * dy || 1));
        const distance = Math.hypot(a.x + t * dx - pointer.x, a.y + t * dy - pointer.y);
        if (distance >= radius) continue;
        const u = ax + t * (bx - ax), v = ay + t * (by - ay);
        if (u < clip[0] || v < clip[1] || u > clip[2] || v > clip[3]) continue;
        found = fromTile([x + u, y + v], zoom);
        radius = distance;
      }
    }
    return found;
  }

  /** Trails on some tiles of the ground, up to where they are gone. While some load, the closest ones that cover the same place stand in. */
  places(ground: Place[], distance: Distance, gone: number): DrawnTrails[] {
    type Square = Place & { away: number };
    const split = (tile: Place): Square[] => {
      const away = distance(tile);
      if (away === null || away >= gone) return [];
      return tile.zoom >= FIRST_ZOOM ? [{ ...tile, away }] : quartersOf(tile).flatMap(split);
    };
    const squares = new Map(ground.filter(({ zoom }) => zoom >= FIRST_ZOOM - 1).map((tile) => {
      const square = heldBy(tile, TRAIL_TILES_ZOOM);
      return [Object.values(square).join(), square];
    }));
    const tiles = [...squares.values()].flatMap(split);
    this.rated.want(tiles);
    this.mapped.want(tiles.filter((tile) => !this.rated.get(tile)));
    for (const other of this.others) other.want(tiles);
    return tiles.flatMap(({ away, ...own }): DrawnTrails[] => {
      const { zoom, x, y } = own;
      const place = (from: Tiles<Trails>, tile: Place, clip = WHOLE): DrawnTrails[] => {
        const trails = from.get(tile);
        if (!trails) return [];
        return [{ ...tile, shape: trails.shape, points: trails.points, clip, away }];
      };
      const parent = (from: Tiles<Trails>) => {
        for (let up = 1; zoom - up >= FIRST_ZOOM; up++) {
          const span = 2 ** up;
          const [left, top] = [modulo(x, span) / span, (y % span) / span];
          const found = place(from, heldBy(own, zoom - up), [left, top, left + 1 / span, top + 1 / span]);
          if (found.length) return found;
        }
        return [];
      };
      const children = (from: Tiles<Trails>) => quartersOf(own).map((tile) => place(from, tile));
      const closest = (from: Tiles<Trails>) => {
        const found = place(from, own);
        if (found.length) return found;
        const finer = children(from);
        return finer.every(({ length }) => length) ? finer.flat() : parent(from);
      };
      const others = this.others.flatMap(closest);
      // Ratings that are known stay until the next ones, rather than give way to trails without any.
      const known = closest(this.rated);
      if (known.length) return [...known, ...others];
      const mapped = place(this.mapped, own);
      if (mapped.length) return [...mapped, ...others];
      const coarser = parent(this.mapped);
      return [...(coarser.length ? coarser : children(this.mapped).flat()), ...others];
    });
  }
}
