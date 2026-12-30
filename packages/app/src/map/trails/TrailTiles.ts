import { clamp, fromTile, heldBy, type LonLat, modulo, type Place, quartersOf, toTile, worldMeters } from "@hikairn/engine";
import { type Ground, Tiles } from "@hikairn/engine/scene";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import type { Map as MapLibre } from "maplibre-gl";
import { POINT_SIZE } from "../../data/lines.ts";
import type { TrailSet } from "../../data/trails.ts";
import { hasHikes, lookAt } from "../../data/around.ts";
import { trailLines } from "../../data/workshop.ts";
import { FIRST_ZOOM, TRAIL_TILES_ZOOM } from "../../zooms.ts";
import { type Drawn, freeShape, type Shape, shapeOf, WHOLE } from "./TrailShapes.ts";

/** Tiles loaded at the same time. */
const ASKED = 8;

const keyOf = ({ zoom, x, y }: Place) => `${zoom}/${modulo(x, 2 ** zoom)}/${y}`;

/** How far a tile starts, or nothing where it is out of view. */
type Distance = (tile: Place) => number | null;

/** Chooses and loads the trails of the view. */
export class TrailTiles {
  private map: MapLibre;
  private ground: Ground;
  /** The trails as they are mapped, and those where nobody may walk. */
  private mapped: Tiles<Shape>;
  private closed: Tiles<Shape>;
  /** The trails with their ratings, and the parts of marked hikes that none of them covers. */
  private rated: Tiles<Shape>;
  private hikes: Tiles<Shape>;
  /** The relief under each tile, for some version of the ground, and nothing where a finer one is on its way. */
  private reliefs = new Map<string, ReliefUnder | null>();
  private version = -1;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, ground: Ground) {
    this.map = map;
    this.ground = ground;
    const under = (place: Place) => this.reliefs.get(keyOf(place)) ?? undefined;
    const create = (set: TrailSet, detail?: (place: Place) => number) => new Tiles<Shape>({
      atOnce: ASKED,
      load: async (place) => shapeOf(await trailLines(set, place.zoom, place.x, place.y, detail && under(place))),
      detail,
      free: (shape) => freeShape(gl, shape),
      ready: () => map.triggerRepaint(),
    });
    [this.mapped, this.closed] = [create("mapped"), create("closed")];
    const finest = (place: Place) => under(place)?.zoom ?? 0;
    [this.rated, this.hikes] = [create("rated", finest), create("hikes", finest)];
  }

  /** Asks for the ratings of the tiles whose relief is there. */
  private rate(tiles: Place[]) {
    const { ground, reliefs } = this;
    if (!ground.ready) return;
    if (ground.version !== this.version) reliefs.clear();
    this.version = ground.version;
    for (const tile of tiles) if (!reliefs.has(keyOf(tile))) reliefs.set(keyOf(tile), ground.reliefUnder(tile, true));
    const known = (set: Tiles<Shape>, tile: Place) => !!(reliefs.get(keyOf(tile)) || set.get(tile));
    this.rated.want(tiles.filter((tile) => known(this.rated, tile)));
    this.hikes.want(tiles.filter((tile) => known(this.hikes, tile) && hasHikes(tile)));
  }

  /** Restrict the search on the ground, then measure the distance on the screen. */
  nearest(drawn: Drawn[], place: LonLat, within: number, pointer: { x: number; y: number }, radius: number): LonLat | null {
    const reach = within / worldMeters(place[1]);
    let found: LonLat | null = null;
    for (const { zoom, x, y, clip, shape: { data: points } } of drawn) {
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

  /**
   * Trails on the tiles of the ground, up to where they are gone. While some load, the closest ones that cover the same place stand in.
   * Ratings read the relief that the ground has, so they come after it and get finer with it.
   */
  places(distance: Distance, gone: number): Drawn[] {
    type Square = Place & { away: number };
    const split = (tile: Place): Square[] => {
      const away = distance(tile);
      if (away === null || away >= gone) return [];
      return tile.zoom >= FIRST_ZOOM ? [{ ...tile, away }] : quartersOf(tile).flatMap(split);
    };
    const squares = new Map(this.ground.surface.tiles.filter(({ zoom }) => zoom >= FIRST_ZOOM - 1).map((tile) => {
      const square = heldBy(tile, TRAIL_TILES_ZOOM);
      return [Object.values(square).join(), square];
    }));
    const tiles = [...squares.values()].flatMap(split);
    // Their service is run by volunteers, so it is only asked where the map comes to rest.
    if (!this.map.isMoving()) lookAt([...tiles].sort((a, b) => a.away - b.away));
    this.rate(tiles);
    this.closed.want(tiles);
    // The widest ones reach far around the view, so there is something to show at once wherever it goes.
    const widest = new Map(tiles.map((tile) => heldBy(tile, FIRST_ZOOM)).map((tile) => [Object.values(tile).join(), tile]));
    this.mapped.want([...tiles.filter((tile) => tile.zoom > FIRST_ZOOM && !this.rated.get(tile)), ...widest.values()]);
    return tiles.flatMap(({ away, ...own }): Drawn[] => {
      const { zoom, x, y } = own;
      const place = (from: Tiles<Shape>, tile: Place, clip = WHOLE): Drawn[] => {
        const shape = from.get(tile);
        return shape ? [{ ...tile, shape, clip, away }] : [];
      };
      const parent = (from: Tiles<Shape>) => {
        for (let up = 1; zoom - up >= FIRST_ZOOM; up++) {
          const span = 2 ** up;
          const [left, top] = [modulo(x, span) / span, (y % span) / span];
          const found = place(from, heldBy(own, zoom - up), [left, top, left + 1 / span, top + 1 / span]);
          if (found.length) return found;
        }
        return [];
      };
      const children = (from: Tiles<Shape>) => quartersOf(own).map((tile) => place(from, tile));
      const closest = (from: Tiles<Shape>) => {
        const found = place(from, own);
        if (found.length) return found;
        const finer = children(from);
        return finer.every(({ length }) => length) ? finer.flat() : parent(from);
      };
      const others = [this.closed, this.hikes].flatMap(closest);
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
