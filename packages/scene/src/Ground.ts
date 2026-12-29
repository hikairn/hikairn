import { fromTile, modulo, TILE_SIZE } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { LEVELS, SPAN } from "./groundShaders.ts";
import { Lighting } from "./Lighting.ts";
import { exposureOf, type Look, toRgb } from "./look.ts";
import { Pace } from "./Pace.ts";
import { indexOf, type Piece, Pieces } from "./Pieces.ts";
import { allCompiled } from "./programs.ts";
import type { GroundSource, Sun } from "./source.ts";
import { LOOKED } from "./shadeShaders.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { Surface } from "./Surface.ts";
import { viewOf } from "./view.ts";

/** Where it was measured, relief is known down to rocks. Elsewhere, the finest level that exists shows. */
const FINEST = 17;
/** How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would leave out what is close. */
const AHEAD = 1;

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
  /** Whether some light is about to be worked out between two pictures, and what tells that the graphics card is done with the last one. */
  private waiting = false;
  private working: WebGLSync | null = null;
  /** Whether some light may have to be worked out. */
  private stale = true;
  /** How many times the ground changed, for those who keep what they read of it. */
  version = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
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
    if (pieces.receive(map.isMoving() && !this.pace!.spare)) {
      this.stale = true;
      this.version++;
    }
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.prepared) {
      if (!allCompiled(gl)) return map.triggerRepaint();
      this.air.start(USUAL_ALTITUDE);
      this.prepared = performance.now();
    }
    if (this.stale && this.pace!.spare && !(this.pace!.late && map.isMoving())) {
      this.light(false);
      this.version++;
      if (this.stale) map.triggerRepaint();
    } else if (this.stale && !map.isMoving()) this.lightBetween();
    if (!this.ready) {
      const shown = [...this.shown()];
      this.ready = performance.now() - this.prepared > PATIENCE || (shown.length > 0 && shown.every(({ lit }) => lit));
      if (!this.ready) return map.triggerRepaint();
    }
    this.surface.draw({ finest: this.finest, stateOf: this.stateOf, uniforms: (origin) => this.uniforms(origin) });
    const view = viewOf(map, input);
    this.sky = this.air.look(view, this.uniforms(view.origin));
  }

  /** Holds the ground around the camera, and asks for what the view shows and for what its light looks at. */
  private follow(pieces: Pieces) {
    const tiles = this.surface.tiles();
    const held = `${this.finest}/${this.origins}/${tiles.map(({ key }) => key)}`;
    if (held === this.held) return;
    this.held = held;
    this.stale = true;
    for (const [level, [west, north]] of this.origins.entries()) {
      for (let i = 0; i < SPAN * SPAN; i++) pieces.hold(this.finest - level, west + (i % SPAN), north + Math.floor(i / SPAN));
    }
    const wanted = new Set<Piece>();
    for (const quarter of this.quarters()) {
      const [finest] = this.holding(...quarter);
      if (finest) for (const piece of [finest, ...this.lookedAtFrom(finest)]) wanted.add(piece);
    }
    pieces.want(wanted);
  }

  /** The ground that the light of a piece looks at: from its sides on, always coarser and further. */
  private *lookedAtFrom({ zoom, x, y }: Piece) {
    const beyond = LOOKED / TILE_SIZE;
    for (let level = zoom - 1; level > this.finest - LEVELS && level >= 0; level--) {
      const size = 2 ** (level - zoom);
      for (let row = Math.floor(y * size - beyond); row < (y + 1) * size + beyond; row++) {
        for (let column = Math.floor(x * size - beyond); column < (x + 1) * size + beyond; column++) {
          const piece = this.pieces!.at(level, column, row);
          if (piece) yield piece;
        }
      }
    }
  }

  /** Lights some of what the view shows. A piece waits for all that its light looks at, so that it is lit once and for good. */
  private light(sparing: boolean) {
    const { finest, moment } = this;
    const queue = [...this.shown()].filter((piece) => piece.known && piece.lit?.moment !== moment && [...this.lookedAtFrom(piece)].every(({ answered }) => answered));
    this.stale = this.lighting.work({ late: this.pace!.late, sparing, queue, finest, moment, uniforms: this.uniformsOf });
  }

  /**
   * Lights the ground between two pictures, for a graphics card without time to spare: one piece at a time, so that it is free as soon as the
   * map moves. All that the view shows then changes at once.
   */
  private lightBetween() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      const { map, working } = this;
      const gl = this.gl!;
      this.waiting = false;
      if (map._removed || map.isMoving()) return;
      if (this.pace!.spare) return map.triggerRepaint();
      if (working && gl.getSyncParameter(working, gl.SYNC_STATUS) !== gl.SIGNALED) return this.lightBetween();
      gl.deleteSync(working);
      this.light(true);
      this.working = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      // The map remembers what it has bound.
      map.painter.context.setDirty();
      if (this.stale) return this.lightBetween();
      this.version++;
      map.triggerRepaint();
    });
  }

  /** What the heights of a tile come from: the finest piece that holds it, and which ones are there beside it. */
  private stateOf = (zoom: number, x: number, y: number) => {
    for (const piece of this.holding(zoom, x, y)) {
      if (!piece.known) continue;
      const beside = Array.from({ length: 9 }, (_, i) => Number(this.pieces!.at(piece.zoom, piece.x - 1 + (i % 3), piece.y - 1 + Math.floor(i / 3))?.known ?? false));
      return `${piece.zoom}:${beside}`;
    }
    return null;
  };

  /** From 0 for a view of the Earth to 1 for a view of a place. */
  private closeness = () => Math.min(1, Math.max(0, this.map.getZoom() - 9));

  /** Finest level that shows something new at a distance, the centre of the view being at 1. */
  levelAt = (away: number) => Math.min(LEVELS - 1, Math.max(0, Math.floor(this.finest - this.map.getZoom() + 1 + Math.log2(Math.max(away, 0.01)))));

  /** Pieces that hold a square of the world, given by its zoom, column and row, the finest first. */
  private *holding(zoom: number, x: number, y: number) {
    for (let level = Math.min(zoom, this.finest); level > this.finest - LEVELS && level >= 0; level--) {
      const piece = this.pieces!.at(level, Math.floor(x / 2 ** (zoom - level)), Math.floor(y / 2 ** (zoom - level)));
      if (piece) yield piece;
    }
  }

  /** The quarters of the tiles of the map, as wide as a piece each. */
  private quarters() {
    return this.surface.tiles().flatMap(({ zoom, x, y }) => [0, 1, 2, 3].map((quarter) => [zoom + 1, 2 * x + (quarter % 2), 2 * y + (quarter >> 1)] as const));
  }

  /** Pieces that light the tiles of the map: for each quarter of them the finest one, and those that stand in for it until it is there. */
  private shown() {
    const found = new Set<Piece>();
    for (const quarter of this.quarters()) {
      for (const piece of this.holding(...quarter)) {
        if (piece.known || !piece.answered) found.add(piece);
        if (piece.known) break;
      }
    }
    return found;
  }

  /** Where a tile is in the piece that lights one of its quarters: its corner, its width, then the picture of the piece, or -1 without any. */
  lightOf(zoom: number, x: number, y: number, quarter: number) {
    for (const piece of this.holding(zoom + 1, 2 * x + (quarter % 2), 2 * y + (quarter >> 1))) {
      if (!piece.lit) continue;
      const size = 2 ** (piece.zoom - zoom);
      return [x * size - piece.x, y * size - piece.y, size, indexOf(piece.zoom, piece.x, piece.y)];
    }
    return [0, 0, 1, -1];
  }

  private sunAt(place: readonly [number, number]): Sun {
    const lonLat = fromTile([modulo(place[0], 1), place[1]], 0);
    return this.moment === null ? usualSun(lonLat[1]) : sunAt(this.moment, lonLat);
  }

  /** What the shaders need to light a piece. */
  private uniformsOf = ({ zoom, x, y }: Piece) => {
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
      u_heights: pieces!.heights, u_level: this.finest - this.map.getZoom() + 1, u_lights: pieces!.lights, u_waters: pieces!.water, u_finest: modulo(this.finest, LEVELS), u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN), modulo(north, SPAN)];
      }),
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...this.air.uniforms(),
      // The whole Earth shows both day and night, and no eye gets used to both.
      u_exposure: this.air.exposureAt(sun.altitude) ** this.closeness(), u_exposed: exposureOf(look),
      u_airShown: look.air, u_ice: toRgb(look.ice), u_wall: toRgb(look.wall),
      u_contour: look.contours ? toRgb(look.contours.colour) : [0, 0, 0], u_contours: look.contours?.at(this.map.getZoom()) ?? [0, 0],
    };
  }
}
