import { TILE_SIZE } from "@rando/engine";
import { wrap } from "comlink";
import type { Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import type { GroundApi } from "../data/ground.ts";
import { lightOf, type Sun } from "../data/sun.ts";
import { cameraGround, centreGround, worldMetres } from "./Heights.ts";
import { square } from "./square.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
const LEVELS = 6;
/** Tiles across the window of a level. */
const SPAN = 4;
const SIZE = SPAN * TILE_SIZE;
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

/** Reads the ground around the camera. Positions are relative to the ground under it, the world being 1 wide. Level 0 is the finest. */
const groundShader = `
const int LEVELS = ${LEVELS};
const int SIZE = ${SIZE};
uniform highp sampler2DArray u_heights;
uniform mediump sampler2DArray u_lights;
uniform vec4 u_windows[LEVELS];
uniform float u_pixels;
uniform int u_finest;
uniform float u_metres;

int layerOf(int level) { return (u_finest + LEVELS - level) % LEVELS; }
vec2 pixelOf(vec2 place, int level) { return place * u_pixels * exp2(-float(level)) + u_windows[level].xy; }
bool within(vec2 pixel) { return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2))); }
float pixelHeight(ivec2 pixel, int level) {
  return texelFetch(u_heights, ivec3((pixel + ivec2(u_windows[level].zw)) & (SIZE - 1), layerOf(level)), 0).r;
}

float groundHeight(vec2 place, int from) {
  for (int level = max(from, 0); level < LEVELS; level++) {
    vec2 pixel = pixelOf(place, level) - 0.5;
    if (!within(pixel)) continue;
    ivec2 corner = ivec2(floor(pixel));
    vec4 around = vec4(pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level), pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
    if (min(min(around.x, around.y), min(around.z, around.w)) < -9999.0) continue;
    vec2 part = fract(pixel);
    vec2 rows = mix(around.xz, around.yw, part.x);
    return mix(rows.x, rows.y, part.y);
  }
  return 0.0;
}`;

/** Follows a ray from each point of the ground to the sun. */
const shadowShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_level;
uniform vec3 u_sun;
out vec4 light;
${groundShader}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_level);
  float pixel = u_metres / u_pixels * exp2(float(u_level));
  float flatPart = max(length(u_sun.xy), 0.001);
  vec2 direction = u_sun.xy / flatPart / u_metres;
  float rise = u_sun.z / flatPart;
  float reached = 1.0;
  float away = pixel * 1.5;
  for (int i = 0; i < 64; i++) {
    float ray = height + pixel * 0.15 + away * rise;
    if (ray > 9000.0) break;
    // The sun is not a point, so shadows get softer with distance, and coarser heights are enough.
    int level = u_level + int(max(0.0, log2(away / pixel * 0.1)));
    reached = min(reached, 0.5 + (ray - groundHeight(place + direction * away, level)) / (away * 0.025 + pixel * 0.25));
    if (reached <= 0.0) break;
    away *= 1.14;
  }
  light = vec4(smoothstep(0.0, 1.0, reached), 0.0, 0.0, 1.0);
}`;

/** Looks around each point of the ground for how much of the sky the slopes leave visible. */
const skyShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_level;
out vec4 light;
${groundShader}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_level);
  float pixel = u_metres / u_pixels * exp2(float(u_level));
  float open = 0.0;
  for (int side = 0; side < 12; side++) {
    float angle = (float(side) + 0.5) * 0.5235988;
    vec2 direction = vec2(cos(angle), sin(angle)) / u_metres;
    float steepest = 0.0;
    float away = pixel * 1.5;
    for (int i = 0; i < 12; i++) {
      int level = u_level + int(max(0.0, log2(away / pixel * 0.25)));
      steepest = max(steepest, (groundHeight(place + direction * away, level) - height) / away);
      away *= 1.6;
    }
    open += 1.0 / (1.0 + steepest * steepest);
  }
  // Zero means not known yet.
  light = vec4(0.0, max(open / 12.0, 0.02), 0.0, 1.0);
}`;

/** Light received by a place, 1 being open flat ground in the usual light. */
export const lightShader = `
${groundShader}
uniform vec3 u_sun;
uniform vec3 u_direct;
uniform vec3 u_sky;
uniform float u_relief;

/** Slope towards the east and the south, and whether it is known. */
vec3 slopeIn(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level) - 0.5;
  if (!within(pixel)) return vec3(0.0);
  ivec2 corner = ivec2(floor(pixel));
  vec2 part = fract(pixel);
  vec2 slope = vec2(0.0);
  float lowest = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 step = ivec2(i % 2, i / 2);
    ivec2 at = corner + step;
    vec4 sides = vec4(pixelHeight(at + ivec2(1, 0), level), pixelHeight(at - ivec2(1, 0), level), pixelHeight(at + ivec2(0, 1), level), pixelHeight(at - ivec2(0, 1), level));
    lowest = min(lowest, min(min(sides.x, sides.y), min(sides.z, sides.w)));
    vec2 share = mix(1.0 - part, part, vec2(step));
    slope += (sides.xz - sides.yw) * share.x * share.y;
  }
  if (lowest < -9999.0) return vec3(0.0);
  return vec3(slope * 0.5 * u_pixels / u_metres * exp2(-float(level)), 1.0);
}

/** Slope, share of the sun and share of the sky. */
vec4 groundIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    vec3 slope = slopeIn(place, level);
    if (slope.z == 0.0) continue;
    vec2 light = texture(u_lights, vec3((pixelOf(place, level) + u_windows[level].zw) / float(SIZE), layerOf(level))).rg;
    if (light.g > 0.015) return vec4(slope.xy, light);
  }
  return vec4(0.0, 0.0, 1.0, 1.0);
}

vec3 lightAt(vec2 place, float level) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  vec4 ground = mix(groundIn(place, first), groundIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
  vec3 normal = normalize(vec3(-ground.xy, 1.0));
  // The sky and the slopes in front are brighter on the side of the sun, which gives a shape to what is in the shade.
  vec3 brightest = normalize(vec3(u_sun.xy, 1.0));
  float open = ground.w * (1.0 + dot(normal, brightest)) / (1.0 + brightest.z);
  vec3 received = u_direct * ground.z * max(dot(normal, u_sun), 0.0) + u_sky * open;
  return pow(received, vec3(u_relief));
}`;

interface Piece {
  key: string;
  zoom: number;
  x: number;
  y: number;
  known: boolean;
  /** How much of the relief around was known when its light was worked out, and for which sun. */
  sky: number;
  shadow: number;
  sun?: Sun;
}

const worker = wrap<GroundApi>(new Worker(new URL("../data/ground.ts", import.meta.url), { type: "module" }));
const modulo = (value: number, by: number) => ((value % by) + by) % by;
const keyOf = (zoom: number, x: number, y: number) => `${zoom}/${x}/${y}`;
const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

/**
 * The relief around the camera and the light it gets. Every piece belongs to a fixed place of the world,
 * so its light stays the same when the camera moves, turns or zooms.
 */
export class Ground {
  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private heights!: WebGLTexture;
  private lights!: WebGLTexture;
  private target!: WebGLFramebuffer;
  private vertices!: WebGLVertexArrayObject;
  private shadow!: twgl.ProgramInfo;
  private sky!: twgl.ProgramInfo;
  private pieces: Piece[] = [];
  private arrivals: { piece: Piece; heights: Float32Array }[] = [];
  /** Whether some light may have to be worked out. */
  private stale = true;
  private finest = 0;
  private origins: [x: number, y: number][] = [];
  private sun: Sun = { azimuth: 0, altitude: 90 };
  private relief = 1;

  /** Photos already hold some of the shade of their slopes, so they need less. */
  set(sun: Sun, relief: number) {
    this.sun = sun;
    this.relief = relief;
    this.stale = true;
    this.map?.triggerRepaint();
  }

  start(map: MapLibre, gl: WebGL2RenderingContext) {
    if (this.gl === gl) return;
    this.map = map;
    this.gl = gl;
    gl.getExtension("EXT_color_buffer_float");
    const context = gl as unknown as WebGLRenderingContext;
    const stack = (format: number, filter: number) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, SIZE, SIZE, LEVELS);
      for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return texture;
    };
    this.heights = stack(gl.R32F, gl.NEAREST);
    this.lights = stack(gl.RG8, gl.LINEAR);
    this.target = gl.createFramebuffer();
    this.vertices = gl.createVertexArray();
    this.shadow = twgl.createProgramInfo(context, [square, shadowShader]);
    this.sky = twgl.createProgramInfo(context, [square, skyShader]);
    this.pieces = Array.from({ length: LEVELS * SPAN * SPAN }, () => ({ key: "", zoom: 0, x: 0, y: 0, known: false, sky: 0, shadow: 0 }));
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(fov: number) {
    const { map, gl } = this;
    if (!gl) return;
    const camera = cameraGround(map, fov);
    const centre = centreGround(map);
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
    if (this.stale) this.light(gl);
  }

  /** Gives a tile its place, and asks for its relief if it is not there. */
  private hold(gl: WebGL2RenderingContext, zoom: number, x: number, y: number) {
    const index = indexOf(zoom, x, y);
    const key = keyOf(zoom, x, y);
    if (this.pieces[index].key === key) return;
    const piece: Piece = { key, zoom, x, y, known: false, sky: 0, shadow: 0 };
    this.pieces[index] = piece;
    this.stale = true;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(modulo(x, SPAN) * TILE_SIZE, modulo(y, SPAN) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    gl.colorMask(true, true, true, true);
    for (const [texture, value] of [[this.heights, NOTHING], [this.lights, 0]] as const) {
      this.aim(gl, piece, texture);
      gl.clearBufferfv(gl.COLOR, 0, [value, value, 0, 0]);
    }
    gl.disable(gl.SCISSOR_TEST);
    if (zoom < 0 || y < 0 || y >= 2 ** zoom) return;
    worker.heights(zoom, modulo(x, 2 ** zoom), y).then((heights) => {
      if (!heights) return;
      this.arrivals.push({ piece, heights });
      this.map.triggerRepaint();
    }, () => {
      // Asked again once the camera moves.
      if (this.pieces[index] === piece) piece.key = "";
    });
  }

  private receive(gl: WebGL2RenderingContext) {
    this.arrivals = this.arrivals.filter(({ piece }) => this.pieces[indexOf(piece.zoom, piece.x, piece.y)] === piece);
    if (!this.arrivals.length) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.heights);
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const { piece, heights } of this.arrivals.splice(0, ARRIVALS)) {
      const { zoom, x, y } = piece;
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY, 0, modulo(x, SPAN) * TILE_SIZE, modulo(y, SPAN) * TILE_SIZE, modulo(zoom, LEVELS), TILE_SIZE, TILE_SIZE, 1, gl.RED, gl.FLOAT, heights,
      );
      piece.known = true;
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.stale = true;
    if (this.arrivals.length) this.map.triggerRepaint();
  }

  /** Draws the next pixels into the place of a piece. */
  private aim(gl: WebGL2RenderingContext, { zoom, x, y }: Piece, texture = this.lights) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, modulo(zoom, LEVELS));
    gl.viewport(modulo(x, SPAN) * TILE_SIZE, modulo(y, SPAN) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }

  /** Pieces known around one, at its own level and at the coarser ones, where its light looks further. */
  private around({ zoom, x, y }: Piece) {
    let count = 0;
    for (let level = zoom; level > this.finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const place = [level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3)] as const;
        const piece = this.pieces[indexOf(...place)];
        if (piece.known && piece.key === keyOf(...place)) count++;
      }
    }
    return count;
  }

  /** Works out a few pieces at each frame, the finest first. A piece only starts again when more is known around it. */
  private light(gl: WebGL2RenderingContext) {
    const shown = this.pieces.filter(({ known, zoom }) => known && zoom <= this.finest && zoom > this.finest - LEVELS).sort((a, b) => b.zoom - a.zoom);
    const skies = shown.filter((piece) => piece.sky < this.around(piece));
    const shadows = shown.filter((piece) => piece.sun !== this.sun || piece.shadow < this.around(piece));
    this.stale = skies.length > SKIES || shadows.length > SHADOWS;
    if (!skies.length && !shadows.length) return;

    gl.bindVertexArray(this.vertices);
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND, gl.SCISSOR_TEST]) gl.disable(test);
    const draw = (program: twgl.ProgramInfo, pieces: Piece[]) => {
      if (!pieces.length) return;
      gl.useProgram(program.program);
      for (const piece of pieces) {
        this.aim(gl, piece);
        const size = 1 / 2 ** piece.zoom;
        // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
        twgl.setUniforms(program, { ...this.uniforms([piece.x * size, piece.y * size]), u_tile: [0, 0, size], u_level: this.finest - piece.zoom });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    gl.colorMask(false, true, false, false);
    const seen = skies.slice(0, SKIES);
    draw(this.sky, seen);
    for (const piece of seen) piece.sky = this.around(piece);
    gl.colorMask(true, false, false, false);
    const shaded = shadows.slice(0, SHADOWS);
    draw(this.shadow, shaded);
    for (const piece of shaded) Object.assign(piece, { shadow: this.around(piece), sun: this.sun });
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (this.stale) this.map.triggerRepaint();
  }

  /** Level whose pixels are about two on the screen, at the centre of the view. */
  levelAt = (zoom: number) => this.finest - zoom + 1;

  /** What the shaders need to read the ground around a place of the world. */
  uniforms([x, y]: readonly [number, number]) {
    const [azimuth, altitude] = [this.sun.azimuth, this.sun.altitude].map((angle) => (angle * Math.PI) / 180);
    return {
      u_heights: this.heights, u_lights: this.lights, u_finest: modulo(this.finest, LEVELS), u_metres: worldMetres(this.map),
      u_pixels: TILE_SIZE * 2 ** this.finest,
      u_windows: this.origins.flatMap(([west, north], level) => {
        const scale = 2 ** (this.finest - level);
        return [(x * scale - west) * TILE_SIZE, (y * scale - north) * TILE_SIZE, modulo(west, SPAN) * TILE_SIZE, modulo(north, SPAN) * TILE_SIZE];
      }),
      u_sun: [Math.sin(azimuth) * Math.cos(altitude), -Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude)],
      ...lightOf(this.sun.altitude), u_relief: this.relief,
    };
  }
}
