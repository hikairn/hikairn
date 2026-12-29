import { fromTile, type LonLat, modulo, toTile, worldMetres } from "@rando/engine";
import { type Ground, type Place, Tiles } from "@rando/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import { hasExposure, POINT_SIZE } from "../../data/lines.ts";
import { rating } from "../../data/rating.ts";
import { TRAIL_TILES_ZOOM } from "../../data/sources.ts";
import { RATING_ZOOM } from "../../store.ts";
import { GONE, workedOutUpTo } from "../distance.ts";
import { type Drawn, type Shape, type TrailShapes, WHOLE } from "./TrailShapes.ts";

/** Zoom of the first tiles, which are also used from further away. */
export const FIRST_ZOOM = 10;
/** Tiles loaded at the same time. */
const ASKED = 8;

/** The trails of a tile. */
interface Trails {
  shape: Shape;
  /** Its points, to find the one that is pointed at. */
  points: Float32Array;
  exposed: boolean;
}
/** How far a tile starts, or nothing where it is out of view. */
type Distance = (zoom: number, x: number, y: number) => number | null;

/** Chooses and loads the trails of the view. */
export class TrailTiles {
  private map: MapLibre;
  private ground: Ground;
  /** The trails as they are mapped, and those that already have their ratings. */
  private mapped: Tiles<Trails>;
  private rated: Tiles<Trails>;

  constructor(map: MapLibre, ground: Ground, shapes: TrailShapes) {
    this.map = map;
    this.ground = ground;
    [this.mapped, this.rated] = [false, true].map((rated) => new Tiles<Trails>({
      atOnce: ASKED,
      load: async ({ zoom, x, y }) => {
        const points = await rating.trailLines(zoom, x, y, rated);
        const exposed = points.some((value, i) => i % POINT_SIZE === POINT_SIZE - 1 && hasExposure(value));
        return { points, exposed, shape: { data: points, buffers: [], count: 0 } };
      },
      free: ({ shape }) => shapes.free(shape),
      ready: () => map.triggerRepaint(),
    }));
  }

  /** What is known of the trails of a tile. */
  private at(place: Place) {
    return this.rated.get(place) ?? this.mapped.get(place);
  }

  /** Restrict the search on the ground, then measure the distance on the screen. */
  nearest(drawn: Drawn[], place: LonLat, within: number, pointer: { x: number; y: number }, radius: number): LonLat | null {
    const reach = within / worldMetres(place[1]);
    let found: LonLat | null = null;
    for (const { zoom, x, y, clip } of drawn) {
      const points = this.at({ zoom, x, y })?.points;
      if (!points) continue;
      const [px, py] = toTile(place, zoom);
      const left = px - x, top = py - y, margin = reach * 2 ** zoom;
      if (Math.max(-left, left - 1, -top, top - 1) > margin) continue;
      for (let from = 0; from + POINT_SIZE < points.length; from += POINT_SIZE) {
        const to = from + POINT_SIZE;
        if (points[from + 3] < 0 || points[from + 3] !== points[to + 3]) continue;
        const ax = points[from], ay = points[from + 1], bx = points[to], by = points[to + 1];
        if (left < Math.min(ax, bx) - margin || left > Math.max(ax, bx) + margin ||
            top < Math.min(ay, by) - margin || top > Math.max(ay, by) + margin) continue;
        const a = this.map.project(fromTile([x + ax, y + ay], zoom));
        const b = this.map.project(fromTile([x + bx, y + by], zoom));
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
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

  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown() {
    const rated = this.rated.inView.filter(({ shape }) => shape.count);
    return !rated.length || rated.some(({ exposed }) => exposed);
  }

  /** Trails on the tiles of the ground, up to where they are gone. While some load, the closest ones that cover the same place stand in. */
  places(distance: Distance): Drawn[] {
    const rated = workedOutUpTo(this.map.getZoom());
    type Square = Place & { away: number };
    /** Tiles too coarse to be rated are split where ratings show. */
    const split = (zoom: number, x: number, y: number): Square[] => {
      const away = distance(zoom, x, y);
      if (away === null || away >= GONE) return [];
      if (zoom >= FIRST_ZOOM && (zoom >= RATING_ZOOM || away >= rated)) return [{ zoom, x, y, away }];
      return [0, 1, 2, 3].flatMap((i) => split(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    };
    const squares = new Map(this.ground.surface.tiles().filter(({ zoom }) => zoom >= FIRST_ZOOM - 1).map(({ zoom, x, y }) => {
      const up = Math.max(zoom - TRAIL_TILES_ZOOM, 0);
      const square = [zoom - up, x >> up, y >> up] as const;
      return [square.join(), square];
    }));
    const tiles = [...squares.values()].flatMap((square) => split(...square));
    this.rated.want(tiles.filter(({ zoom, away }) => zoom >= RATING_ZOOM && away < rated));
    this.mapped.want(tiles.filter((tile) => !this.rated.get(tile)));
    return tiles.flatMap(({ zoom, x, y, away }): Drawn[] => {
      const place = (zoom: number, x: number, y: number, clip = WHOLE): Drawn[] => {
        const trails = this.at({ zoom, x, y });
        return trails ? [{ zoom, x, y, shape: trails.shape, clip, away }] : [];
      };
      const own = place(zoom, x, y);
      if (own.length) return own;
      for (let up = 1; zoom - up >= FIRST_ZOOM; up++) {
        const span = 2 ** up;
        const [left, top] = [modulo(x, span) / span, (y % span) / span];
        const parent = place(zoom - up, x >> up, y >> up, [left, top, left + 1 / span, top + 1 / span]);
        if (parent.length) return parent;
      }
      return [0, 1, 2, 3].flatMap((i) => place(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    });
  }
}
