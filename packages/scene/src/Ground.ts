import { fromTile, modulo, TILE_SIZE } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { INNER, LEVELS, SPAN } from "./groundShaders.ts";
import { Lighting } from "./Lighting.ts";
import { exposureOf, type Look, toRgb } from "./look.ts";
import { Pace } from "./Pace.ts";
import { indexOf, type Piece, Pieces } from "./Pieces.ts";
import { allCompiled } from "./programs.ts";
import type { GroundSource, Sun } from "./source.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { Surface } from "./Surface.ts";
import { sightOf, viewOf } from "./view.ts";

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
  /** When the ground last changed, and how many times it did, for those who keep what they read of it. */
  changed = 0;
  version = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  /** For each corner of the tiles inside each level, 1 when the relief is known on all its sides, 0 when it is not. */
  private corners: number[] = [];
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
    this.noteChange();
    this.map?.triggerRepaint();
  }

  private noteChange() {
    this.changed = performance.now();
    this.version++;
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
    const before = `${this.finest}/${this.origins}`;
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
    const moved = before !== `${this.finest}/${this.origins}`;
    if (moved) {
      this.version++;
      // What the view shows first, and before it the ground that stands in for the rest.
      const inSight = sightOf(viewOf(map, input));
      const held = this.origins.flatMap(([west, north], level) => Array.from({ length: SPAN * SPAN }, (_, i) => ({ zoom: this.finest - level, x: west + (i % SPAN), y: north + Math.floor(i / SPAN) })));
      const turnOf = (place: (typeof held)[number]) => (inSight([place.x / 2 ** place.zoom, place.y / 2 ** place.zoom], 1 / 2 ** place.zoom) ? 0 : 1);
      for (const { zoom, x, y } of held.sort((a, b) => turnOf(a) - turnOf(b))) if (pieces.hold(zoom, x, y)) this.stale = true;
    }
    const received = pieces.receive(map.isMoving() && !this.pace!.spare);
    if (received) {
      this.stale = true;
      this.noteChange();
    }
    if (moved || received) this.corners = this.knownCorners(pieces);
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.prepared) {
      if (!allCompiled(gl)) return map.triggerRepaint();
      this.air.start(USUAL_ALTITUDE);
      this.prepared = performance.now();
    }
    if (this.stale && this.pace!.spare && !(this.pace!.late && map.isMoving())) {
      if (this.light(false).shown) this.noteChange();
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

  private light(sparing: boolean) {
    const { finest, moment } = this;
    const shown = this.shown();
    const result = this.lighting.work({ late: this.pace!.late, sparing, finest, moment, reads: (piece) => shown.has(piece), uniforms: this.uniformsOf });
    this.stale = result.left > 0;
    return result;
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
      const { shown, leftInSight } = this.light(true);
      this.working = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      // The map remembers what it has bound.
      map.painter.context.setDirty();
      if (shown && !leftInSight) {
        this.noteChange();
        map.triggerRepaint();
      }
      if (this.stale) this.lightBetween();
    });
  }

  private knownCorners(pieces: Pieces) {
    return this.origins.flatMap(([west, north], level) => {
      const zoom = this.finest - level;
      // Nothing is missing beyond the edge of the maps.
      const known = (x: number, y: number) => y < 0 || y >= 2 ** zoom || pieces.at(zoom, x, y)?.known;
      return Array.from({ length: INNER * INNER }, (_, i) => {
        const [x, y] = [west + 1 + (i % INNER), north + 1 + Math.floor(i / INNER)];
        return Number(known(x, y) && known(x - 1, y) && known(x, y - 1) && known(x - 1, y - 1));
      });
    });
  }

  /**
   * What the heights of a square of the world come from: the share of each level that is read, from its own to the first that is whole, as
   * that one hides those after it. It is `null` when no level holds the square up to all its sides.
   */
  private stateOf = ([x, y]: readonly [number, number], zoom: number) => {
    const size = 1 / 2 ** zoom;
    let [state, known] = ["", false];
    for (let level = Math.max(this.finest - zoom, 0); level < LEVELS; level++) {
      const scale = 2 ** (this.finest - level);
      const [west, north] = this.origins[level];
      const [left, right] = [Math.floor(x * scale) - west, Math.ceil((x + size) * scale) - west];
      const [top, bottom] = [Math.floor(y * scale) - north, Math.ceil((y + size) * scale) - north];
      if (right < 0 || bottom < 0 || left > SPAN || top > SPAN) continue;
      const shares: number[] = [];
      for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) shares.push(row < 1 || column < 1 || row >= SPAN || column >= SPAN ? 0 : this.corners[(level * INNER + row - 1) * INNER + column - 1]);
      if (shares.every((share) => share === 0)) continue;
      // At the edge of a level, what is read also depends on where that edge is.
      state += `${this.finest - level}:${shares.includes(0) ? `${west}/${north}:` : ""}${shares};`;
      known ||= !shares.includes(0);
      if (shares.every((share) => share === 1)) break;
    }
    return known ? state : null;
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

  /** Pieces that light the tiles of the map: for each quarter of them the finest one, and those that stand in for it until it is there. */
  private shown() {
    const found = new Set<Piece>();
    for (const { zoom, x, y } of this.surface.tiles()) {
      for (let quarter = 0; quarter < 4; quarter++) {
        for (const piece of this.holding(zoom + 1, 2 * x + (quarter % 2), 2 * y + (quarter >> 1))) {
          if (piece.known || !piece.asked) found.add(piece);
          if (piece.known) break;
        }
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
      u_heights: pieces!.heights, u_known: this.corners, u_level: this.finest - this.map.getZoom() + 1, u_lights: pieces!.lights, u_waters: pieces!.water, u_finest: modulo(this.finest, LEVELS), u_origin: y,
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
