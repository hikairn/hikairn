import { allHeldBy, clamp, fromTile, heldBy, type LonLat, numberOf, partOf, type Place, quartersOf, toTile, worldMeters } from "@hikairn/engine";
import { type Ground, Tiles } from "@hikairn/engine/scene";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import type { Map as MapLibre } from "maplibre-gl";
import type { ColorMode } from "../../colors.ts";
import { POINT_SIZE } from "../../data/lines.ts";
import type { TrailSet } from "../../data/trails.ts";
import { hasHikes, lookAt } from "../hikesInView.ts";
import { workshop } from "../../data/workshop.ts";
import { TRAIL_TILES_ZOOM, WIDEST_ZOOM } from "../../zooms.ts";
import { type Drawn, freeShape, type Shape, shapeOf, WHOLE } from "./TrailShapes.ts";

/** How far a tile starts, or nothing where it is out of view. */
type Distance = (tile: Place) => number | null;

/** Chooses and loads the trails of the view. */
export class TrailTiles {
  private map: MapLibre;
  private ground: Ground;
  /** The trails as they are mapped, with those where nobody may walk. */
  private mapped: Tiles<Shape>;
  /** The same with what the relief says of them, and the parts of marked hikes that none of them covers. */
  private rated: Tiles<Shape>;
  private hikes: Tiles<Shape>;
  /** The relief under each tile, for some version of the ground, and nothing where a finer one is on its way. */
  private reliefs = new Map<number, ReliefUnder | null>();
  private version = -1;
  /** Whether the colors tell something of the relief. The grades come from the map, so nothing is worked out for them. */
  private onRelief = false;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, ground: Ground) {
    this.map = map;
    this.ground = ground;
    const create = (set: TrailSet, under?: (place: Place) => ReliefUnder | undefined) => new Tiles<Shape>({
      turn: set,
      load: async (place) => shapeOf(await workshop.trailLines(set, place.zoom, place.x, place.y, under?.(place))),
      detail: under && ((place) => under(place)?.zoom ?? 0),
      free: (shape) => freeShape(gl, shape),
      ready: () => map.triggerRepaint(),
    });
    this.mapped = create("mapped");
    const relief = (place: Place) => this.reliefs.get(numberOf(place)) ?? undefined;
    map.once("remove", () => { for (const tiles of [this.mapped, this.rated, this.hikes]) tiles.clear(); });
    [this.rated, this.hikes] = [create("rated", relief), create("hikes", (place) => (this.onRelief ? relief(place) : undefined))];
  }

  /** Asks for what the relief says, on the tiles where it is there. */
  private rate(tiles: Place[]) {
    const { ground, reliefs } = this;
    if (!ground.ready) return;
    if (ground.version !== this.version) reliefs.clear();
    this.version = ground.version;
    for (const tile of tiles) if (!reliefs.has(numberOf(tile))) reliefs.set(numberOf(tile), ground.reliefUnder(tile, true));
    const known = (set: Tiles<Shape>, tile: Place) => !!(reliefs.get(numberOf(tile)) || set.get(tile));
    this.rated.want(tiles.filter((tile) => known(this.rated, tile)));
    this.hikes.want(tiles.filter((tile) => known(this.hikes, tile) && hasHikes(tile)));
  }

  /** Restrict the search on the ground, then measure the distance on the screen. */
  nearest(drawn: Drawn[], shows: (levels: number) => boolean, place: LonLat, within: number, pointer: { x: number; y: number }, radius: number): LonLat | null {
    const reach = within / worldMeters(place[1]);
    let found: LonLat | null = null;
    for (const { zoom, x, y, clip, shape: { data: points } } of drawn) {
      const [px, py] = toTile(place, zoom);
      const left = px - x, top = py - y, margin = reach * 2 ** zoom;
      if (Math.max(-left, left - 1, -top, top - 1) > margin) continue;
      for (let from = 0; from + POINT_SIZE < points.length; from += POINT_SIZE) {
        const to = from + POINT_SIZE;
        if (points[from + 2] < 0 || points[from + 2] !== points[to + 2] || !shows(points[from + 3])) continue;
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
  places(color: ColorMode, distance: Distance, gone: number): Drawn[] {
    this.onRelief = color !== "grade";
    type Square = Place & { away: number };
    const split = (tile: Place): Square[] => {
      const away = distance(tile);
      if (away === null || away >= gone) return [];
      return tile.zoom >= WIDEST_ZOOM ? [{ ...tile, away }] : quartersOf(tile).flatMap(split);
    };
    const tiles = allHeldBy(this.ground.surface.tiles.filter(({ zoom }) => zoom >= WIDEST_ZOOM - 1), TRAIL_TILES_ZOOM).flatMap(split);
    // Their service is run by volunteers, so it is only asked where the map comes to rest.
    if (!this.map.isMoving()) lookAt([...tiles].sort((a, b) => a.away - b.away));
    if (this.onRelief) this.rate(tiles);
    else this.hikes.want(tiles.filter(hasHikes));
    const known = (tile: Place) => this.onRelief && !!this.rated.get(tile);
    // The widest ones reach far around the view, so there is something to show at once wherever it goes.
    this.mapped.want([...tiles.filter((tile) => tile.zoom > WIDEST_ZOOM && !known(tile)), ...allHeldBy(tiles, WIDEST_ZOOM)]);
    return tiles.flatMap(({ away, ...own }): Drawn[] => {
      const place = (from: Tiles<Shape>, tile: Place, clip = WHOLE): Drawn[] => {
        const shape = from.get(tile);
        return shape ? [{ ...tile, shape, clip, away }] : [];
      };
      const parent = (from: Tiles<Shape>) => {
        for (let zoom = own.zoom - 1; zoom >= WIDEST_ZOOM; zoom--) {
          const wide = heldBy(own, zoom);
          const [left, top, size] = partOf(own, wide);
          const found = place(from, wide, [left, top, left + size, top + size]);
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
      const others = closest(this.hikes);
      // Known ratings stay until the next ones are ready. They hold the grades too, so they also stand in for the others.
      const [rated, mapped] = [closest(this.rated), place(this.mapped, own)];
      for (const found of this.onRelief ? [rated, mapped] : [mapped, rated]) if (found.length) return [...found, ...others];
      const coarser = parent(this.mapped);
      return [...(coarser.length ? coarser : children(this.mapped).flat()), ...others];
    });
  }
}
