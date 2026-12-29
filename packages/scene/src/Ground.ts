import { fromTile, modulo, TILE_SIZE } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { INNER, LEVELS, SPAN } from "./groundShaders.ts";
import { Lighting } from "./Lighting.ts";
import { type Look, toRgb, usualOf } from "./look.ts";
import { FINER } from "./facets.ts";
import { Pace } from "./Pace.ts";
import { type Piece, Pieces } from "./Pieces.ts";
import { allCompiled } from "./programs.ts";
import type { GroundSource, Sun } from "./source.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { Surface } from "./Surface.ts";
import { reachesOf, sightOf, type View, viewOf } from "./view.ts";

/** Where it was measured, relief is known down to rocks. Elsewhere, the finest level that exists shows. */
const FINEST = 17;
/** How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would leave out what is close. */
const AHEAD = 1;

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
  /** When the ground last changed, and how many times it did, for those who keep what they read of it. */
  changed = 0;
  version = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  /** For each corner of the tiles inside each level, 1 when the relief is known on all its sides, 0 when it is not. */
  private corners: number[] = [];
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
    const ahead = centre.map((to, i) => (to - camera[i]) * 2 ** this.finest);
    const kept = Math.min(1, AHEAD / Math.max(...ahead.map(Math.abs), AHEAD));
    this.origins = [];
    for (let level = LEVELS - 1; level >= 0; level--) {
      const zoom = this.finest - level;
      const [west, north] = camera.map((from, i) => Math.round(from * 2 ** zoom + ahead[i] * kept - SPAN / 2));
      this.origins[level] = [west, north];
    }
    const moved = before !== `${this.finest}/${this.origins}`;
    if (moved) {
      this.version++;
      // The widest ground first, as it stands in for the rest.
      for (let level = LEVELS - 1; level >= 0; level--) {
        const [west, north] = this.origins[level];
        for (let i = 0; i < SPAN * SPAN; i++) if (pieces.hold(this.finest - level, west + (i % SPAN), north + Math.floor(i / SPAN))) this.stale = true;
      }
    }
    const received = pieces.receive();
    if (received) {
      this.stale = true;
      this.noteChange();
    }
    if (moved || received) this.corners = this.knownCorners(pieces);
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.ready && pieces.all.every(({ asked, zoom }) => asked || zoom > Math.max(this.finest - LEVELS + 1, 0)) && allCompiled(gl)) {
      this.air.start(USUAL_ALTITUDE);
      this.ready = true;
    }
    if (!this.ready) return map.triggerRepaint();
    if (this.stale) {
      this.stale = this.lighting.work({ moving: map.isMoving(), late: this.pace!.late, finest: this.finest, moment: this.moment, reads: this.readBy(viewOf(map, input)), uniforms: (origin) => this.uniforms(origin) });
      if (this.stale) {
        this.noteChange();
        map.triggerRepaint();
      }
    }
    this.surface.draw({ finest: this.finest, stateOf: this.stateOf, uniforms: (origin) => this.uniforms(origin) });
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

  /** How the usual ground is exposed. */
  usual = () => usualOf(this.look);

  /** From 0 for a view of the Earth to 1 for a view of a place. */
  closeness = () => Math.min(1, Math.max(0, this.map.getZoom() - 9));

  /** Finest level that shows something new at a distance, the centre of the view being at 1. */
  levelAt = (away: number) => Math.min(LEVELS - 1, Math.max(0, Math.floor(this.finest - this.map.getZoom() + 1 + Math.log2(Math.max(away, 0.01)))));

  /** Tells whether a view reads a piece: it is in sight, and no other level is read there instead. */
  private readBy(view: View) {
    const [inSight, reaches] = [sightOf(view), reachesOf(view)];
    return ({ zoom, x, y }: Piece) => {
      const [corner, size] = [[x / 2 ** zoom, y / 2 ** zoom], 1 / 2 ** zoom];
      if (!inSight(corner, size)) return false;
      const [first, last] = reaches(corner, size).map(this.levelAt);
      const level = this.finest - zoom;
      if (level < first - Math.ceil(FINER)) return false;
      // Coarser levels stand in for those that are not there.
      return level <= last || [0, 1, 2, 3].some((i) => !this.pieces!.at(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1))?.known);
    };
  }

  private sunAt(place: readonly [number, number]): Sun {
    const lonLat = fromTile([modulo(place[0], 1), place[1]], 0);
    return this.moment === null ? usualSun(lonLat[1]) : sunAt(this.moment, lonLat);
  }

  /** What the shaders need to read the ground around a place of the world. */
  uniforms([x, y]: readonly [number, number]) {
    const { pieces, look } = this;
    const [heights, lights, water, around] = [pieces!.heights, pieces!.lights, pieces!.water, pieces!.around].map(({ texture }) => texture);
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: heights, u_known: this.corners, u_level: this.finest - this.map.getZoom() + 1, u_lights: lights, u_waters: water, u_around: around, u_finest: modulo(this.finest, LEVELS), u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN) * TILE_SIZE, modulo(north, SPAN) * TILE_SIZE];
      }),
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...this.air.uniforms(),
      // The whole Earth shows both day and night, and no eye gets used to both.
      u_exposure: this.air.exposureAt(sun.altitude) ** this.closeness(), u_local: this.closeness(),
      u_airShown: look.air, u_ice: toRgb(look.ice), u_wall: toRgb(look.wall),
      u_contour: look.contours ? toRgb(look.contours.colour) : [0, 0, 0], u_contours: look.contours?.at(this.map.getZoom()) ?? [0, 0],
    };
  }
}
