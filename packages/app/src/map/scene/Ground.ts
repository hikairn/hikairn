import { fromTile, TILE_SIZE } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";
import type { ProgramInfo } from "twgl.js";
import { toRgb } from "../../colours.ts";
import { COVER_SIZE } from "../../data/cover.ts";
import { RETRY } from "../../data/fetch.ts";
import { groundData } from "../../data/ground.ts";
import { type Sun, sunAt, USUAL_ALTITUDE, usualSun } from "../../data/sun.ts";
import { contoursAt } from "../contours.ts";
import { PHOTO_COLOURS, palettes } from "../style.ts";
import { Air, brightness } from "./air.ts";
import { cameraGround, centreGround } from "./camera.ts";
import { AROUND, CEILING_SIZE, INNER, LEVELS, SIZE, SPAN } from "./groundShaders.ts";
import { ceilingsShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { compiled } from "./programs.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { Surface } from "./Surface.ts";
import { treeUniforms } from "./treeShaders.ts";

/** Where it was measured, relief is known down to rocks. Elsewhere, the finest level that exists shows. */
const FINEST = 17;
/** From here, a pixel of the cover is as large as a tree. */
const COVER_FINEST = 14;
/** How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would leave out what is close. */
const AHEAD = 1;
/** Height of what is not known. */
const NOTHING = -99_999;
/** Pieces of ground whose view of the sky, then shadows, then light from all around, are worked out in a frame. */
const IN_A_FRAME = { sky: 3, shadow: 8, around: 8 };
type Work = keyof typeof IN_A_FRAME;
/** Time that finer relief takes to replace the one before, in milliseconds. */
const COMING_IN = 500;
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
  /** Usual colours of the ground, of woods and of ice, and that of contour lines. */
  ground: string;
  wood: string;
  ice: string;
  contour: string;
}
export const LOOKS = {
  light: { photos: false, tone: 0.3, exposed: 1, ground: palettes.light.ground, wood: palettes.light.wood, ice: palettes.light.ice, contour: palettes.light.contour },
  dark: { photos: false, tone: 1.3, exposed: 1.45, ground: palettes.dark.ground, wood: palettes.dark.wood, ice: palettes.dark.ice, contour: palettes.dark.contour },
  photos: { photos: true, tone: 0.5, exposed: 2.2, ...PHOTO_COLOURS, contour: palettes.dark.contour },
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
  /** Whether its relief was answered, even by nothing. */
  asked: boolean;
  known: boolean;
  /** 1 once its water and glaciers are there, 2 with its trees. */
  covered: number;
  /** How much of the relief around was known when its light was worked out, and for which time. */
  sky: number;
  shadow: number;
  around: number;
  shadowMoment?: number | null;
  aroundMoment?: number | null;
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
    const stack = (format: number, filter: number, size = SIZE, layers = LEVELS) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, size, size, layers);
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return texture;
    };
    this.heights = stack(gl.R32F, gl.NEAREST);
    this.lights = stack(gl.RGBA8, gl.LINEAR);
    this.covers = stack(gl.RGBA8, gl.LINEAR, SPAN * COVER_SIZE);
    this.ceilings = stack(gl.RGBA16F, gl.LINEAR, SPAN * CEILING_SIZE, LEVELS * AROUND);
    this.air = new Air(gl);
    this.surface = new Surface(map, gl);
    this.target = gl.createFramebuffer();
    this.shadow = createSquareProgram(gl, shadowShader);
    this.sky = createSquareProgram(gl, opennessShader);
    this.shaded = createSquareProgram(gl, ceilingsShader);
    this.pieces = Array.from({ length: LEVELS * SPAN * SPAN }, () => ({ key: "", zoom: 0, x: 0, y: 0, asked: false, known: false, covered: 0, sky: 0, shadow: 0, around: 0 }));
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(fov: number) {
    const { map, gl } = this;
    if (!gl) return;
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
      for (let i = 0; i < SPAN * SPAN; i++) this.hold(gl, zoom, west + (i % SPAN), north + Math.floor(i / SPAN));
    }
    this.receive(gl);
    this.followCorners(performance.now());
    // Shaders are compiled in the background while the relief is on its way, so the page never stops.
    if (!this.ready && this.pieces.every(({ asked, zoom }) => asked || zoom > Math.max(this.finest - LEVELS + 1, 0)) && compiled(gl)) {
      this.air.start(USUAL_ALTITUDE);
      this.ready = true;
    }
    if (!this.ready) return map.triggerRepaint();
    if (this.stale) this.light(gl);
    this.surface.draw({ state: String([this.finest, this.origins, this.corners]), finest: this.finest, knows: this.knows, uniforms: (origin) => this.uniforms(origin) });
  }

  private pieceAt(zoom: number, x: number, y: number): Piece | undefined {
    const piece = this.pieces[indexOf(zoom, x, y)];
    return piece.key === keyOf(zoom, x, y) ? piece : undefined;
  }

  private followCorners(now: number) {
    const before = this.since;
    this.since = new Map();
    this.corners = this.origins.flatMap(([west, north], level) => {
      const zoom = this.finest - level;
      // Nothing is missing beyond the edge of the maps.
      const known = (x: number, y: number) => y < 0 || y >= 2 ** zoom || this.pieceAt(zoom, x, y)?.known;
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

  /** Whether a level holds the relief of a whole square of the world, up to all its sides. */
  private knows = ([x, y]: readonly [number, number], size: number) => this.origins.some(([west, north], level) => {
    const scale = 2 ** (this.finest - level);
    const [left, right] = [Math.floor(x * scale) - west, Math.ceil((x + size) * scale) - west];
    const [top, bottom] = [Math.floor(y * scale) - north, Math.ceil((y + size) * scale) - north];
    if (left < 1 || top < 1 || right >= SPAN || bottom >= SPAN) return false;
    for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) if (!this.corners[(level * INNER + row - 1) * INNER + column - 1]) return false;
    return true;
  });

  /** Gives a tile its place, and asks for its relief if it is not there. */
  private hold(gl: WebGL2RenderingContext, zoom: number, x: number, y: number) {
    const index = indexOf(zoom, x, y);
    const key = keyOf(zoom, x, y);
    if (this.pieces[index].key === key) return;
    const piece: Piece = { key, zoom, x, y, asked: false, known: false, covered: 0, sky: 0, shadow: 0, around: 0 };
    this.pieces[index] = piece;
    this.stale = true;
    gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (const [texture, size, value] of [[this.heights, TILE_SIZE, NOTHING], [this.lights, TILE_SIZE, 0], [this.covers, COVER_SIZE, 0], [this.ceilings, CEILING_SIZE, 0]] as const) {
      this.aim(gl, piece, texture, size);
      gl.scissor(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
      for (let i = 0; i < this.layersOf(texture); i++) gl.clearBufferfv(gl.COLOR, i, [value, value, value, 0]);
    }
    gl.disable(gl.SCISSOR_TEST);
    if (zoom < 0 || y < 0 || y >= 2 ** zoom) {
      piece.asked = true;
      return;
    }
    const column = modulo(x, 2 ** zoom);
    const ask = async (request: () => Promise<Float32Array | Uint8Array | null>) => {
      while (this.pieces[index] === piece) {
        const content = await request().catch(() => undefined);
        piece.asked = true;
        this.map.triggerRepaint();
        if (content) this.arrivals.push({ piece, content });
        if (content !== undefined) return;
        await new Promise((resolve) => setTimeout(resolve, RETRY));
      }
    };
    const askAll = async () => {
      await ask(() => groundData.heights(zoom, column, y));
      if (zoom > COVER_FINEST) return;
      await ask(() => groundData.cover(zoom, column, y, false));
      // Trees stand on the relief, so they come after it.
      await ask(() => groundData.cover(zoom, column, y, true));
    };
    askAll();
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
        piece.covered++;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.stale = true;
    this.changed = performance.now();
    if (this.arrivals.length) this.map.triggerRepaint();
  }

  private layersOf = (texture: WebGLTexture) => (texture === this.ceilings ? AROUND : 1);

  /** Draws the next pixels into the place of a piece. */
  private aim(gl: WebGL2RenderingContext, { zoom, x, y }: Piece, texture = this.lights, size = TILE_SIZE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    const layers = this.layersOf(texture);
    for (let i = 0; i < AROUND; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, i < layers ? texture : null, 0, modulo(zoom, LEVELS) + i * LEVELS);
    gl.drawBuffers(Array.from({ length: layers }, (_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.viewport(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
  }

  /** What is known around a piece, at its own level and at the coarser ones, where its light looks further. Only trees that are close count. */
  private around({ zoom, x, y }: Piece) {
    let count = 0;
    for (let level = zoom; level > this.finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const place = [level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3)] as const;
        const piece = this.pieces[indexOf(...place)];
        if (piece.key === keyOf(...place)) count += Number(piece.known) + Number(piece.covered > 1 && level === Math.min(zoom, COVER_FINEST));
      }
    }
    return count;
  }

  /**
   * Works out a few pieces at each frame: first those without any light, then those with more relief known around them than before,
   * the finest before the others. What slopes send to each other comes last, as it reads their light.
   */
  private light(gl: WebGL2RenderingContext) {
    const shown = this.pieces
      .filter(({ known, zoom }) => known && zoom <= this.finest && zoom > this.finest - LEVELS)
      .map((piece) => ({ piece, count: this.around(piece) }))
      .sort((a, b) => b.piece.zoom - a.piece.zoom);
    const waiting = (work: Work) => shown
      .filter(({ piece, count }) => piece[work] < count || (work !== "sky" && piece[`${work}Moment`] !== this.moment))
      .sort((a, b) => Number(a.piece[work] > 0) - Number(b.piece[work] > 0));
    const [skies, shadows, arounds] = [waiting("sky"), waiting("shadow"), waiting("around")];
    this.stale = skies.length > 0 || shadows.length > 0 || arounds.length > 0;
    if (!this.stale) return;
    this.changed = performance.now();

    // Light is worked out once for the relief to come, and not again at each step of its way in.
    const settled = this.corners.map(Math.ceil);
    const draw = (program: ProgramInfo, pieces: { piece: Piece }[], texture = this.lights, tileSize = TILE_SIZE) => {
      for (const { piece } of pieces) {
        this.aim(gl, piece, texture, tileSize);
        const size = 1 / 2 ** piece.zoom;
        // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
        drawSquare(gl, program, { ...this.uniforms([piece.x * size, piece.y * size]), u_known: settled, u_tile: [0, 0, size], u_ownLevel: this.finest - piece.zoom });
      }
    };
    gl.colorMask(false, true, true, true);
    draw(this.sky, skies.slice(0, IN_A_FRAME.sky));
    for (const { piece, count } of skies.slice(0, IN_A_FRAME.sky)) piece.sky = count;
    gl.colorMask(true, false, false, false);
    draw(this.shadow, shadows.slice(0, IN_A_FRAME.shadow));
    for (const { piece, count } of shadows.slice(0, IN_A_FRAME.shadow)) Object.assign(piece, { shadow: count, shadowMoment: this.moment });
    gl.colorMask(true, true, true, true);
    if (skies.length <= IN_A_FRAME.sky && shadows.length <= IN_A_FRAME.shadow) {
      draw(this.shaded, arounds.slice(0, IN_A_FRAME.around), this.ceilings, CEILING_SIZE);
      for (const { piece, count } of arounds.slice(0, IN_A_FRAME.around)) Object.assign(piece, { around: count, aroundMoment: this.moment });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.stale) this.map.triggerRepaint();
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
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: this.heights, u_known: this.corners, u_level: this.finest - this.map.getZoom() + 1, u_lights: this.lights, u_covers: this.covers, u_finest: modulo(this.finest, LEVELS), u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN) * TILE_SIZE, modulo(north, SPAN) * TILE_SIZE];
      }),
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0], u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...treeUniforms([x, y]), ...this.air.uniforms(), u_ceilings: this.ceilings,
      // The whole Earth shows both day and night, and no eye gets used to both.
      u_exposure: this.air.exposureAt(sun.altitude) ** this.closeness(), u_local: this.closeness(), u_tone: this.look.tone, u_photos: this.look.photos, u_airShown: airOver(this.look), u_wood: toRgb(this.look.wood), u_ice: toRgb(this.look.ice),
      u_contour: toRgb(this.look.contour), u_contours: (!this.look.photos && contoursAt(this.map.getZoom())) || [0, 0],
    };
  }
}
