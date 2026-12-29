import { fromTile, modulo, TILE_SIZE } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { LEVELS, SPAN } from "./groundShaders.ts";
import { Lighting } from "./Lighting.ts";
import { exposureOf, type Look, toRgb } from "./look.ts";
import { Pace } from "./Pace.ts";
import { type Placed, Pieces } from "./Pieces.ts";
import { allCompiled } from "./programs.ts";
import type { GroundSource, Sun } from "./source.ts";
import { LOOKED } from "./shadeShaders.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { Surface } from "./Surface.ts";
import type { Place } from "./Tiles.ts";
import { viewOf } from "./view.ts";

/** Where it was measured, relief is known down to rocks. Elsewhere, the finest level that exists shows. */
const FINEST = 17;
/** How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would leave out what is close. */
const AHEAD = 1;

/** Zooms between which the eye gets used to the light. The whole Earth shows both day and night, and no eye gets used to both. */
const USED = [3, 10] as const;

/** Time that the first picture waits for its light, in milliseconds. On a slow network, the map shows before its relief. */
const PATIENCE = 2000;

/**
 * The relief around the camera and the light it gets. Every piece belongs to a fixed place of the world,
 * so its light stays the same when the camera moves, turns or zooms.
 */
export class Ground {
  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private pieces?: Pieces;
  private lighting!: Lighting;
  private pace?: Pace;
  /** Whether some light may have to be worked out. */
  private stale = true;
  /** How many times the ground changed, for those who keep what they read of it. */
  version = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  /** Picture of each piece of the windows, or -1. */
  private layers: number[] = [];
  /** Tiles and windows for which the ground was asked last. */
  private held = "";
  surface!: Surface;
  private air!: Air;
  /** What shaders need to read the sky of the view. */
  sky: object = {};
  /** When the programs were prepared, or 0. */
  private prepared = 0;
  /** Whether there is something to draw: all that the view shows is lit, or too late. */
  ready = false;
  /** Time chosen for the light, or nothing for the usual morning. */
  private moment: number | null = null;
  private look!: Look;
  readonly source: GroundSource;

  constructor(source: GroundSource) {
    this.source = source;
  }

  /** To call before the map draws, then each time that something changes. */
  set(moment: number | null, look: Look) {
    this.moment = moment;
    this.look = look;
    this.stale = true;
    this.version++;
    this.map?.triggerRepaint();
  }

  start(map: MapLibre, gl: WebGL2RenderingContext) {
    if (this.gl === gl) return;
    this.map = map;
    this.gl = gl;
    this.ready = false;
    this.prepared = 0;
    gl.getExtension("EXT_color_buffer_float");
    this.pieces = new Pieces(gl, this.source, () => map.triggerRepaint());
    this.lighting = new Lighting(gl, this.pieces);
    this.pace = new Pace(map, gl);
    this.air = new Air(gl);
    this.surface = new Surface(map, gl);
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(input: CustomRenderMethodInput) {
    const { map, gl, pieces } = this;
    if (!gl || !pieces) return;
    this.pace!.next();
    const centre = centreGround(map);
    // From far away, the camera is above what it looks at.
    const close = this.closeness();
    const camera = cameraGround(map, input.fov).map((from, i) => centre[i] + (from - centre[i]) * close);
    this.finest = Math.min(FINEST, Math.ceil(map.getZoom()));
    this.origins = [];
    for (let level = LEVELS - 1; level >= 0; level--) {
      const zoom = this.finest - level;
      // The way to the centre gets short on coarse levels, so there is always one that holds the ground under the camera.
      const ahead = centre.map((to, i) => (to - camera[i]) * 2 ** zoom);
      const kept = AHEAD / Math.max(...ahead.map(Math.abs), AHEAD);
      const [west, north] = camera.map((from, i) => Math.round(from * 2 ** zoom + ahead[i] * kept - SPAN / 2));
      this.origins[level] = [west, north];
    }
    this.follow(pieces);
    if (pieces.receive(this.take)) {
      this.stale = true;
      this.version++;
    }
    this.layers = this.origins.flatMap(([west, north], level) => Array.from({ length: SPAN * SPAN }, (_, i) => {
      const place = { zoom: this.finest - level, x: west + (i % SPAN), y: north + Math.floor(i / SPAN) };
      return this.holds(place) ? (pieces.at(place)?.layer ?? -1) : -1;
    }));
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.prepared) {
      if (!allCompiled(gl)) return map.triggerRepaint();
      this.air.start(USUAL_ALTITUDE);
      this.prepared = performance.now();
    }
    if (this.stale) this.light(pieces);
    if (!this.ready) {
      const { found, complete } = this.shown();
      this.ready = performance.now() - this.prepared > PATIENCE || (found.length > 0 && complete && found.every(({ lit }) => lit));
      if (!this.ready) return map.triggerRepaint();
    }
    this.surface.draw({ finest: this.finest, stateOf: this.stateOf, uniforms: (origin) => this.uniforms(origin) });
    const view = viewOf(map, input);
    this.sky = this.air.look(view, this.uniforms(view.origin));
  }

  /** How many of some pieces of work to do in this picture, for the graphics card to keep up. */
  take = (asked: number) => this.pace!.take(asked);

  /** Asks for what the view shows and for what its light looks at. */
  private follow(pieces: Pieces) {
    const held = `${this.finest}/${this.origins}/${this.surface.tiles().map(({ key }) => key)}`;
    if (held === this.held) return;
    this.held = held;
    this.stale = true;
    const wanted = this.quarters().flatMap((quarter) => {
      const [finest] = this.around(...quarter);
      return finest ? [finest, ...this.lookedAtFrom(finest)] : [];
    });
    pieces.want(wanted.sort((a, b) => a.zoom - b.zoom));
  }

  /** Whether the window of a level holds a place. */
  private holds({ zoom, x, y }: Place) {
    const [west, north] = this.origins[this.finest - zoom];
    return zoom >= 0 && x >= west && x < west + SPAN && y >= north && y < north + SPAN && y >= 0 && y < 2 ** zoom;
  }

  /** The ground that the light of a piece looks at: from its sides on, always coarser and further. */
  private *lookedAtFrom({ zoom, x, y }: Place) {
    const beyond = LOOKED / TILE_SIZE;
    for (let level = zoom - 1; level > this.finest - LEVELS && level >= 0; level--) {
      const size = 2 ** (level - zoom);
      for (let row = Math.floor(y * size - beyond); row < (y + 1) * size + beyond; row++) {
        for (let column = Math.floor(x * size - beyond); column < (x + 1) * size + beyond; column++) {
          const place = { zoom: level, x: column, y: row };
          if (this.holds(place)) yield place;
        }
      }
    }
  }

  /** Lights some of what the view shows: what has no light first, then the oldest. A piece waits for all that its light looks at. */
  private light(pieces: Pieces) {
    const { finest, moment } = this;
    const queue = this.shown().found
      .filter((piece) => piece.lit?.moment !== moment && [...this.lookedAtFrom(piece)].every((place) => pieces.at(place) !== undefined))
      .sort((a, b) => (a.lit?.at ?? 0) - (b.lit?.at ?? 0) || b.zoom - a.zoom);
    const now = queue.slice(0, this.take(queue.length));
    for (const piece of now) this.lighting.light(piece, moment, { ...this.uniformsOf(piece), u_ownLevel: finest - piece.zoom });
    if (now.length) this.version++;
    this.stale = queue.length > now.length;
    if (this.stale) this.map.triggerRepaint();
  }

  /** What the heights of a tile come from: the finest piece that holds it, and which ones are there beside it. */
  private stateOf = (zoom: number, x: number, y: number) => {
    for (const place of this.around(zoom, x, y)) {
      if (!this.pieces!.at(place)) continue;
      const beside = Array.from({ length: 9 }, (_, i) => Number(!!this.pieces!.at({ zoom: place.zoom, x: place.x - 1 + (i % 3), y: place.y - 1 + Math.floor(i / 3) })));
      return `${place.zoom}:${beside}`;
    }
    return null;
  };

  /** From 0 for a view of the Earth to 1 for a view of a place. */
  private closeness = () => this.between(9, 10);

  /** From 0 at a zoom, and before it, to 1 at another. */
  private between = (from: number, to: number) => Math.min(1, Math.max(0, (this.map.getZoom() - from) / (to - from)));

  /** Finest level that shows something new at a distance, the centre of the view being at 1. */
  levelAt = (away: number) => Math.min(LEVELS - 1, Math.max(0, Math.floor(this.finest - this.map.getZoom() + 1 + Math.log2(Math.max(away, 0.01)))));

  /** Places of the pieces around the camera that hold a square of the world, given by its zoom, column and row, the finest first. */
  private *around(zoom: number, x: number, y: number) {
    for (let level = Math.min(zoom, this.finest); level > this.finest - LEVELS && level >= 0; level--) {
      const place = { zoom: level, x: Math.floor(x / 2 ** (zoom - level)), y: Math.floor(y / 2 ** (zoom - level)) };
      if (this.holds(place)) yield place;
    }
  }

  /** The quarters of the tiles of the map, as wide as a piece each. */
  private quarters() {
    return this.surface.tiles().flatMap(({ zoom, x, y }) => [0, 1, 2, 3].map((quarter) => [zoom + 1, 2 * x + (quarter % 2), 2 * y + (quarter >> 1)] as const));
  }

  /** The finest piece that is there for each quarter of the tiles of the map, and whether no finer one can still come. */
  private shown() {
    const found = new Set<Placed>();
    let complete = true;
    for (const quarter of this.quarters()) {
      for (const place of this.around(...quarter)) {
        const piece = this.pieces!.at(place);
        if (piece) {
          found.add(piece);
          break;
        }
        complete &&= piece === null;
      }
    }
    return { found: [...found], complete };
  }

  /** Where a tile is in the piece that lights one of its quarters: its corner, its width, then the picture of the piece, or -1 without any. */
  lightOf(zoom: number, x: number, y: number, quarter: number) {
    for (const place of this.around(zoom + 1, 2 * x + (quarter % 2), 2 * y + (quarter >> 1))) {
      const piece = this.pieces!.at(place);
      if (!piece?.lit) continue;
      const size = 2 ** (place.zoom - zoom);
      return [x * size - place.x, y * size - place.y, size, piece.layer];
    }
    return [0, 0, 1, -1];
  }

  /** Lowest and highest ground in view, in metres. */
  get range() {
    return this.pieces!.range;
  }

  private sunAt(place: readonly [number, number]): Sun {
    const lonLat = fromTile([modulo(place[0], 1), place[1]], 0);
    return this.moment === null ? usualSun(lonLat[1]) : sunAt(this.moment, lonLat);
  }

  /** What the shaders need to light a piece. */
  private uniformsOf = ({ zoom, x, y }: Place) => {
    const size = 1 / 2 ** zoom;
    return { ...this.uniforms([x * size, y * size]), u_southernSun: directionOf(this.sunAt([x * size, (y + 1) * size])) };
  };

  /** What the shaders need to read the ground around a place of the world. */
  uniforms([x, y]: readonly [number, number]) {
    const { pieces, look } = this;
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: pieces!.heights, u_linearHeights: pieces!.linearHeights, u_level: this.finest - this.map.getZoom() + 1, u_lights: pieces!.lights, u_waters: pieces!.water, u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE];
      }),
      u_layers: this.layers,
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...this.air.uniforms(),
      u_exposure: this.air.exposureAt(sun.altitude) ** this.between(...USED), u_exposed: exposureOf(look),
      u_airShown: look.air, u_ice: toRgb(look.ice), u_wall: toRgb(look.wall),
      u_contour: look.contours ? toRgb(look.contours.colour) : [0, 0, 0], u_contours: look.contours?.at(this.map.getZoom()) ?? [0, 0],
    };
  }
}
