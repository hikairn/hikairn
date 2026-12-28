import { fromTile, TILE_SIZE } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { INNER, LEVELS, SPAN } from "./groundShaders.ts";
import { Lighting } from "./Lighting.ts";
import { airOver, brightnessOf, type Look, toRgb } from "./look.ts";
import { keyOf, modulo, Pieces } from "./Pieces.ts";
import { compiled } from "./programs.ts";
import type { GroundSource, Sun } from "./source.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { Surface } from "./Surface.ts";
import { treeUniforms } from "./treeShaders.ts";

/** Where it was measured, relief is known down to rocks. Elsewhere, the finest level that exists shows. */
const FINEST = 17;
/** How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would leave out what is close. */
const AHEAD = 1;
/** Time that finer relief takes to replace the one before, in milliseconds. */
const COMING_IN = 500;

/**
 * The relief around the camera and the light it gets. Every piece belongs to a fixed place of the world,
 * so its light stays the same when the camera moves, turns or zooms.
 */
export class Ground {
  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private pieces?: Pieces;
  private lighting!: Lighting;
  /** Whether some light may have to be worked out. */
  private stale = true;
  /** When the ground last changed. */
  changed = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  /** Share of the relief that is there at each corner of the tiles inside each level. */
  private corners: number[] = [];
  /** When each of them got its relief. */
  private since = new Map<string, number>();
  private surface!: Surface;
  air!: Air;
  /** What the scene has just worked out for its view, for the trails drawn on it: the air, and how the camera renders light. */
  camera: object = {};
  /** Whether there is light yet. Until then, nothing can be drawn. */
  ready = false;
  /** Time chosen for the light, or nothing for the usual morning. */
  private moment: number | null = null;
  private look!: Look;
  readonly source: GroundSource;

  constructor(source: GroundSource) {
    this.source = source;
    source.followPhotos((zoom, x, y) => this.pieces?.notePhoto(zoom, x, y));
  }

  /** To call before the map draws, then each time that something changes. */
  set(moment: number | null, look: Look) {
    this.moment = moment;
    this.look = look;
    this.stale = true;
    this.changed = performance.now();
    this.map?.triggerRepaint();
  }

  start(map: MapLibre, gl: WebGL2RenderingContext) {
    if (this.gl === gl) return;
    this.map = map;
    this.gl = gl;
    this.ready = false;
    gl.getExtension("EXT_color_buffer_float");
    this.pieces = new Pieces(gl, this.source, () => map.triggerRepaint());
    this.lighting = new Lighting(gl, this.pieces);
    this.air = new Air(gl);
    this.surface = new Surface(map, gl);
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(fov: number) {
    const { map, gl, pieces } = this;
    if (!gl || !pieces) return;
    const centre = centreGround(map);
    // From far away, the camera is above what it looks at.
    const close = this.closeness();
    const camera = cameraGround(map, fov).map((from, i) => centre[i] + (from - centre[i]) * close);
    this.finest = Math.min(FINEST, Math.ceil(map.getZoom()));
    const ahead = centre.map((to, i) => (to - camera[i]) * 2 ** this.finest);
    const kept = Math.min(1, AHEAD / Math.max(...ahead.map(Math.abs), AHEAD));
    this.origins = [];
    for (let level = LEVELS - 1; level >= 0; level--) {
      const zoom = this.finest - level;
      const [west, north] = camera.map((from, i) => Math.round(from * 2 ** zoom + ahead[i] * kept - SPAN / 2));
      this.origins[level] = [west, north];
      for (let i = 0; i < SPAN * SPAN; i++) if (pieces.hold(zoom, west + (i % SPAN), north + Math.floor(i / SPAN))) this.stale = true;
    }
    if (this.look.photos) pieces.askPhotos();
    const now = performance.now();
    if (pieces.receive()) {
      this.stale = true;
      this.changed = now;
    }
    this.followCorners(pieces, now);
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.ready && pieces.all.every(({ asked, zoom }) => asked || zoom > Math.max(this.finest - LEVELS + 1, 0)) && compiled(gl)) {
      this.air.start(USUAL_ALTITUDE);
      this.ready = true;
    }
    if (!this.ready) return map.triggerRepaint();
    if (this.stale) {
      this.stale = this.lighting.work({ finest: this.finest, moment: this.moment, known: this.corners.map(Math.ceil), withPhotos: this.look.photos, uniforms: (origin) => this.uniforms(origin) });
      if (this.stale) {
        this.changed = now;
        map.triggerRepaint();
      }
    }
    this.surface.draw({ finest: this.finest, stateOf: this.stateOf, uniforms: (origin) => this.uniforms(origin) });
  }

  private followCorners(pieces: Pieces, now: number) {
    const before = this.since;
    this.since = new Map();
    this.corners = this.origins.flatMap(([west, north], level) => {
      const zoom = this.finest - level;
      // Nothing is missing beyond the edge of the maps.
      const known = (x: number, y: number) => y < 0 || y >= 2 ** zoom || pieces.at(zoom, x, y)?.known;
      return Array.from({ length: INNER * INNER }, (_, i) => {
        const [x, y] = [west + 1 + (i % INNER), north + 1 + Math.floor(i / INNER)];
        if (!known(x, y) || !known(x - 1, y) || !known(x, y - 1) || !known(x - 1, y - 1)) return 0;
        const key = keyOf(zoom, x, y);
        // There is nothing to start from before the first picture, nor under the coarsest level.
        const at = before.get(key) ?? (this.ready && level < LEVELS - 1 ? now : -Infinity);
        this.since.set(key, at);
        const part = Math.min(1, (now - at) / COMING_IN);
        return Math.max(part * part * (3 - 2 * part), 0.001);
      });
    });
    if (this.corners.every((share) => share === 0 || share === 1)) return;
    this.changed = now;
    this.map.triggerRepaint();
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

  /** Photos of the ground, when the map shows some. */
  get photos() {
    return this.look.photos ? this.pieces?.photos : undefined;
  }

  /** Usual brightness of the ground, and how long it is exposed. */
  usual = () => ({ brightness: brightnessOf(this.look), exposed: this.look.exposed });

  /** From 0 for a view of the Earth to 1 for a view of a place. */
  closeness = () => Math.min(1, Math.max(0, this.map.getZoom() - 9));

  private sunAt(place: readonly [number, number]): Sun {
    const lonLat = fromTile([modulo(place[0], 1), place[1]], 0);
    return this.moment === null ? usualSun(lonLat[1]) : sunAt(this.moment, lonLat);
  }

  /** What the shaders need to read the ground around a place of the world. */
  uniforms([x, y]: readonly [number, number]) {
    const { heights, lights, covers, ceilings } = this.pieces!;
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: heights, u_known: this.corners, u_level: this.finest - this.map.getZoom() + 1, u_lights: lights, u_covers: covers, u_finest: modulo(this.finest, LEVELS), u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN) * TILE_SIZE, modulo(north, SPAN) * TILE_SIZE];
      }),
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...treeUniforms([x, y]), ...this.air.uniforms(), u_ceilings: ceilings,
      // The whole Earth shows both day and night, and no eye gets used to both.
      u_exposure: this.air.exposureAt(sun.altitude) ** this.closeness(), u_local: this.closeness(), u_tone: this.look.tone, u_photos: this.look.photos, u_airShown: airOver(this.look), u_wood: toRgb(this.look.wood), u_ice: toRgb(this.look.ice), u_wall: toRgb(this.look.wall),
      u_contour: this.look.contours ? toRgb(this.look.contours.colour) : [0, 0, 0], u_contours: this.look.contours?.at(this.map.getZoom()) ?? [0, 0],
    };
  }
}
