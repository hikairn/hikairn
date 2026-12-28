import { fromTile, TILE_SIZE } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";
import type { ProgramInfo } from "twgl.js";
import { toRgb } from "../../colours.ts";
import { COVER_SIZE } from "../../data/cover.ts";
import { RETRY } from "../../data/fetch.ts";
import { groundData } from "../../data/ground.ts";
import { MORNING, type Sun, sunAt } from "../../data/sun.ts";
import { PHOTO_COLOURS, palettes } from "../style.ts";
import { Air, brightness } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { CEILING_SIZE, LEVELS, SIZE, SPAN } from "./groundShaders.ts";
import { ceilingsShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { compiled } from "./programs.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { treeUniforms } from "./treeShaders.ts";

const FINEST = 14;
/** Where the finest window is, from the ground under the camera to the centre of the view. */
const AHEAD = 0.7;
/** Height of what is not known. */
const NOTHING = -99_999;
/** Pieces of ground whose shadows, then whose view of the sky, are worked out in a frame. */
const SHADOWS = 8;
const SKIES = 3;
/** Pieces of relief sent to the graphics card in a frame. */
const ARRIVALS = 4;

interface Look {
  /** Whether the map shows photos, which hold the light they were taken in. */
  photos: boolean;
  /**
   * Maps and photos are brightened to be pleasant, up to showing grass or rock almost as pale as ice. This takes it back, for the ground
   * to send back the light that it really does: 1 changes nothing, less darkens middle tones, while black and white stay as they are.
   */
  tone: number;
  /** How long a usual view is exposed. */
  exposed: number;
  /** Usual colours of the ground and of woods. */
  ground: string;
  wood: string;
}
export const LOOKS = {
  light: { photos: false, tone: 0.3, exposed: 1, ground: palettes.light.ground, wood: palettes.light.wood },
  dark: { photos: false, tone: 1.3, exposed: 1.45, ground: palettes.dark.ground, wood: palettes.dark.wood },
  photos: { photos: true, tone: 0.5, exposed: 2.2, ...PHOTO_COLOURS },
} satisfies Record<string, Look>;

/** Share of the light that the usual ground sends back. */
function brightnessOf({ tone, ground }: Look) {
  const own = brightness(toRgb(ground).map((value) => value ** 2.2));
  return (own * tone) / (1 + (tone - 1) * own);
}

/**
 * Light of the air and of the sky beside that of the ground. Nothing to choose for photos, as both are true. A drawn map is paler or
 * darker than any ground, and haze is seen by its contrast with it, so there it follows a part of the difference.
 */
const airOver = (look: Look) => (brightnessOf(look) / brightnessOf(LOOKS.photos)) ** 0.375;

interface Piece {
  key: string;
  zoom: number;
  x: number;
  y: number;
  /** Whether its relief is there, then its water, woods and glaciers. */
  known: boolean;
  covered: boolean;
  /** How much of the relief around was known when its light was worked out, and for which time. */
  sky: number;
  shadow: number;
  moment?: number | null;
}

const modulo = (value: number, by: number) => ((value % by) + by) % by;
const keyOf = (zoom: number, x: number, y: number) => `${zoom}/${x}/${y}`;
const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

/** East, south and up. */
function directionOf({ azimuth, altitude }: Sun) {
  const [turn, rise] = [azimuth, altitude].map((angle) => (angle * Math.PI) / 180);
  return [Math.sin(turn) * Math.cos(rise), -Math.cos(turn) * Math.cos(rise), Math.sin(rise)];
}

/**
 * The relief around the camera and the light it gets. Every piece belongs to a fixed place of the world,
 * so its light stays the same when the camera moves, turns or zooms.
 */
export class Ground {
  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private heights!: WebGLTexture;
  private lights!: WebGLTexture;
  private covers!: WebGLTexture;
  private target!: WebGLFramebuffer;
  private ceilings!: WebGLTexture;
  private shadow!: ProgramInfo;
  private sky!: ProgramInfo;
  private shaded!: ProgramInfo;
  private pieces: Piece[] = [];
  private arrivals: { piece: Piece; content: Float32Array | Uint8Array }[] = [];
  /** Whether some light may have to be worked out. */
  private stale = true;
  /** When the ground last changed. */
  changed = 0;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  air!: Air;
  /** What the scene has just worked out for its view, for the trails drawn on it: the air, and how the camera renders light. */
  camera: object = {};
  /** Whether there is light yet. Until then, nothing can be drawn. */
  ready = false;
  /** Time chosen for the light, or nothing for the usual morning. */
  private moment: number | null = null;
  private look: Look = LOOKS.light;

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
    const stack = (format: number, filter: number, size = SIZE) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, size, size, LEVELS);
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return texture;
    };
    this.heights = stack(gl.R32F, gl.NEAREST);
    this.lights = stack(gl.RGBA8, gl.LINEAR);
    this.covers = stack(gl.RGBA8, gl.LINEAR, SPAN * COVER_SIZE);
    this.ceilings = stack(gl.RGBA16F, gl.LINEAR, SPAN * CEILING_SIZE);
    this.air = new Air(gl);
    this.target = gl.createFramebuffer();
    this.shadow = createSquareProgram(gl, shadowShader);
    this.sky = createSquareProgram(gl, opennessShader);
    this.shaded = createSquareProgram(gl, ceilingsShader);
    this.pieces = Array.from({ length: LEVELS * SPAN * SPAN }, () => ({ key: "", zoom: 0, x: 0, y: 0, known: false, covered: false, sky: 0, shadow: 0 }));
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(fov: number) {
    const { map, gl } = this;
    if (!gl) return;
    const centre = centreGround(map);
    // From far away, the camera is above what it looks at.
    const close = this.closeness();
    const camera = cameraGround(map, fov).map((from, i) => centre[i] + (from - centre[i]) * close);
    this.finest = Math.min(FINEST, Math.floor(map.getZoom()));
    this.origins = [];
    for (let level = LEVELS - 1; level >= 0; level--) {
      const zoom = this.finest - level;
      // The wider a level, the further ahead it is needed.
      const [west, north] = camera.map((from, i) => Math.round((from + (centre[i] - from) * AHEAD * 2 ** level) * 2 ** zoom - SPAN / 2));
      this.origins[level] = [west, north];
      for (let i = 0; i < SPAN * SPAN; i++) this.hold(gl, zoom, west + (i % SPAN), north + Math.floor(i / SPAN));
    }
    this.receive(gl);
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.ready && compiled(gl)) {
      this.air.start(MORNING.altitude);
      this.ready = true;
    }
    if (!this.ready) map.triggerRepaint();
    else if (this.stale) this.light(gl);
  }

  /** Gives a tile its place, and asks for its relief if it is not there. */
  private hold(gl: WebGL2RenderingContext, zoom: number, x: number, y: number) {
    const index = indexOf(zoom, x, y);
    const key = keyOf(zoom, x, y);
    if (this.pieces[index].key === key) return;
    const piece: Piece = { key, zoom, x, y, known: false, covered: false, sky: 0, shadow: 0 };
    this.pieces[index] = piece;
    this.stale = true;
    gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (const [texture, size, value] of [[this.heights, TILE_SIZE, NOTHING], [this.lights, TILE_SIZE, 0], [this.covers, COVER_SIZE, 0], [this.ceilings, CEILING_SIZE, 0]] as const) {
      this.aim(gl, piece, texture, size);
      gl.scissor(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
      gl.clearBufferfv(gl.COLOR, 0, [value, value, value, 0]);
    }
    gl.disable(gl.SCISSOR_TEST);
    if (zoom < 0 || y < 0 || y >= 2 ** zoom) return;
    const arrive = (content: Float32Array | Uint8Array | null) => {
      if (!content) return;
      this.arrivals.push({ piece, content });
      this.map.triggerRepaint();
    };
    const column = modulo(x, 2 ** zoom);
    const ask = (request: () => Promise<Float32Array | Uint8Array | null>) => {
      request().then(arrive).catch(() => setTimeout(() => {
        if (this.pieces[index] === piece) ask(request);
      }, RETRY));
    };
    ask(() => groundData.heights(zoom, column, y));
    ask(() => groundData.cover(zoom, column, y));
  }

  private receive(gl: WebGL2RenderingContext) {
    this.arrivals = this.arrivals.filter(({ piece }) => this.pieces[indexOf(piece.zoom, piece.x, piece.y)] === piece);
    if (!this.arrivals.length) return;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const { piece, content } of this.arrivals.splice(0, ARRIVALS)) {
      const [column, row, layer] = [modulo(piece.x, SPAN), modulo(piece.y, SPAN), modulo(piece.zoom, LEVELS)];
      if (content instanceof Float32Array) {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.heights);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, column * TILE_SIZE, row * TILE_SIZE, layer, TILE_SIZE, TILE_SIZE, 1, gl.RED, gl.FLOAT, content);
        piece.known = true;
      } else {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.covers);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, column * COVER_SIZE, row * COVER_SIZE, layer, COVER_SIZE, COVER_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, content);
        piece.covered = true;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.stale = true;
    this.changed = performance.now();
    if (this.arrivals.length) this.map.triggerRepaint();
  }

  /** Draws the next pixels into the place of a piece. */
  private aim(gl: WebGL2RenderingContext, { zoom, x, y }: Piece, texture = this.lights, size = TILE_SIZE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, modulo(zoom, LEVELS));
    gl.viewport(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
  }

  /** Pieces known around one, at its own level and at the coarser ones, where its light looks further. */
  private around({ zoom, x, y }: Piece) {
    let count = 0;
    for (let level = zoom; level > this.finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const place = [level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3)] as const;
        const piece = this.pieces[indexOf(...place)];
        if (piece.key === keyOf(...place)) count += Number(piece.known) + Number(piece.covered);
      }
    }
    return count;
  }

  /** Works out a few pieces at each frame, the finest first. A piece only starts again when more is known around it. */
  private light(gl: WebGL2RenderingContext) {
    const shown = this.pieces.filter(({ known, zoom }) => known && zoom <= this.finest && zoom > this.finest - LEVELS).sort((a, b) => b.zoom - a.zoom);
    const skies = shown.filter((piece) => piece.sky < this.around(piece));
    const shadows = shown.filter((piece) => piece.moment !== this.moment || piece.shadow < this.around(piece));
    this.stale = skies.length > SKIES || shadows.length > SHADOWS;
    if (!skies.length && !shadows.length) return;
    this.changed = performance.now();

    const draw = (program: ProgramInfo, pieces: Piece[], texture = this.lights, tileSize = TILE_SIZE) => {
      for (const piece of pieces) {
        this.aim(gl, piece, texture, tileSize);
        const size = 1 / 2 ** piece.zoom;
        // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
        drawSquare(gl, program, { ...this.uniforms([piece.x * size, piece.y * size]), u_tile: [0, 0, size], u_ownLevel: this.finest - piece.zoom });
      }
    };
    gl.colorMask(false, true, true, true);
    const seen = skies.slice(0, SKIES);
    draw(this.sky, seen);
    for (const piece of seen) piece.sky = this.around(piece);
    gl.colorMask(true, false, false, false);
    const shaded = shadows.slice(0, SHADOWS);
    draw(this.shadow, shaded);
    for (const piece of shaded) Object.assign(piece, { shadow: this.around(piece), moment: this.moment });
    gl.colorMask(true, true, true, true);
    draw(this.shaded, shaded, this.ceilings, CEILING_SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.stale) this.map.triggerRepaint();
  }

  /** Usual brightness of the ground, and how long it is exposed. */
  usual = () => ({ brightness: brightnessOf(this.look), exposed: this.look.exposed });

  /** From 0 for a view of the Earth to 1 for a view of a place. */
  closeness = () => Math.min(1, Math.max(0, this.map.getZoom() - 9));

  private sunAt(place: readonly [number, number]): Sun {
    return this.moment === null ? MORNING : sunAt(this.moment, fromTile([modulo(place[0], 1), place[1]], 0));
  }

  /** What the shaders need to read the ground around a place of the world. */
  uniforms([x, y]: readonly [number, number]) {
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: this.heights, u_level: this.finest - this.map.getZoom() + 1, u_lights: this.lights, u_covers: this.covers, u_finest: modulo(this.finest, LEVELS), u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN) * TILE_SIZE, modulo(north, SPAN) * TILE_SIZE];
      }),
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...treeUniforms([x, y]), ...this.air.uniforms(), u_ceilings: this.ceilings,
      // The whole Earth shows both day and night, and no eye gets used to both.
      u_exposure: this.air.exposureAt(sun.altitude) ** this.closeness(), u_local: this.closeness(), u_tone: this.look.tone, u_photos: this.look.photos, u_airShown: airOver(this.look), u_wood: toRgb(this.look.wood),
    };
  }
}
