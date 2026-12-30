import { heldBy, type Place } from "@hikairn/engine";
import { toRgb } from "./look.ts";
import { createTexture, sendAsIs } from "./pictures.ts";
import type { SnowSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";

/** Tiles kept on the graphics card, 0.5 MB each. A view that would need more of them reads coarser ones. */
const ROOM = 32;
/** In place of the picture of a tile: nothing to show, or nobody knows. */
const [NOTHING, UNKNOWN] = [-1, -2];

/**
 * Lays the snow on what the map paints, and a color on the slopes that hold some and are steep enough for avalanches. Its depth goes along a
 * line with the altitude, so each pixel gets that of its own ground.
 */
export const snowShader = `
/** For each sample: the depth at the level of the sea, what each meter of altitude adds, the least depth, then 1 where all this is known. */
uniform highp sampler2DArray u_snow;
/** The tile in the snow that holds it: its corner, its width, then the picture of this snow. */
uniform vec4 u_snowPlace;
/** Width of the tile, in meters. */
uniform float u_tileMeters;
uniform vec3 u_snowColor;
uniform vec3 u_steepColor;
uniform float u_steepShare;
uniform vec3 u_unknownColor;
/** Depths from which the snow shows, then from which it looks the same, in meters. */
uniform vec2 u_snowDepths;
/** From the first depth to the last: how white the ground gets, the share of it under stripes, then their colors. */
uniform vec2 u_snowWhite;
uniform vec2 u_snowInked;
uniform vec3 u_snowInks[4];

/** Slopes from which avalanches start, as the tangent of 30 degrees, and just before. */
const vec2 STEEP = vec2(0.545, 0.577);
/** Distance over which a slope is measured on each side, in meters, so that a rock is not one. */
const float ASIDE = 10.0;
/** Stripes across a tile. Those of the snow and those that say that nobody knows go two different ways. */
const float STRIPES = 40.0;
/** How much of what is under a stripe it hides. */
const float INK = 0.55;

/** Whether a place is on a stripe, when they cover some share of the ground. */
float striped(float along, float share) {
  float place = along * STRIPES;
  return clamp((0.5 * share - abs(fract(place) - 0.5)) / fwidth(place) + 0.5, 0.0, 1.0);
}

/** Tangent of the slope around a pixel of a piece, whose pixels are so many meters wide. */
float slopeIn(vec2 pixel, int layer, float meters) {
  float aside = max(ASIDE / meters, 1.0);
  // Nothing is read beyond the sides of the piece, so the slope is that of what is left.
  vec2 least = max(pixel - aside, 0.5);
  vec2 most = min(pixel + aside, float(ACROSS) - 0.5);
  vec2 rise = vec2(
    heightIn(vec2(most.x, pixel.y), layer) - heightIn(vec2(least.x, pixel.y), layer),
    heightIn(vec2(pixel.x, most.y), layer) - heightIn(vec2(pixel.x, least.y), layer));
  return length(rise / (most - least)) / meters;
}

/** Color of a part of the tile, which is also given by its piece of ground and its place there. Nothing changes where there is water. */
vec3 snowed(vec3 painted, vec2 part, vec2 inside, vec4 piece, float height, float water) {
  if (u_snowPlace.w == ${NOTHING}.0) return painted;
  vec2 samples = vec2(textureSize(u_snow, 0));
  vec4 snow = u_snowPlace.w < 0.0 ? vec4(0.0) : textureLod(u_snow, vec3(((u_snowPlace.xy + part * u_snowPlace.z) * (samples - 1.0) + 0.5) / samples, u_snowPlace.w), 0.0);
  float land = 1.0 - water;
  vec2 ways = vec2(part.x + part.y, part.x - part.y);
  float unknown = striped(ways.y, 0.5);
  float depth = max(snow.r + snow.g * height, snow.b) / max(snow.a, 0.5);
  // Twice as much snow is the same change, whether there is little or a lot.
  float deep = clamp(log(max(depth, 0.001) / u_snowDepths.x) / log(u_snowDepths.y / u_snowDepths.x), 0.0, 1.0);
  float inked = striped(ways.x, mix(u_snowInked.x, u_snowInked.y, deep));
  if (snow.a < 0.5) return mix(painted, u_unknownColor, land * mix(0.2, INK, unknown));
  land *= smoothstep(0.85, 1.15, depth / u_snowDepths.x);
  if (land == 0.0) return painted;
  vec3 color = mix(painted, u_snowColor, land * mix(u_snowWhite.x, u_snowWhite.y, deep));
  if (u_steepShare > 0.0 && piece.w >= 0.0) {
    float slope = slopeIn(inside * float(ACROSS), int(piece.w), u_tileMeters / (piece.z * float(ACROSS)));
    color = mix(color, u_steepColor, u_steepShare * land * smoothstep(STEEP.x, STEEP.y, slope));
  }
  int ink = min(int(deep * 3.0), 2);
  return mix(color, mix(u_snowInks[ink], u_snowInks[ink + 1], deep * 3.0 - float(ink)), INK * land * inked);
}`;

/** Snow of a tile, then its picture once it is on the graphics card. */
interface Fall {
  numbers?: Float32Array;
  layer?: number;
}

const createStack = (gl: WebGL2RenderingContext, size: number, layers: number) => createTexture(gl, [size, size], { format: gl.RGBA16F, layers });

/** The snow of a source on the graphics card. */
class Snowpack {
  readonly texture: WebGLTexture;
  readonly source: SnowSource;
  private gl: WebGL2RenderingContext;
  private tiles: Tiles<Fall>;
  private layers = Array.from({ length: ROOM }, (_, layer) => layer);
  /** What is asked for, and its finest zoom. */
  private wanted: Place[] = [];
  private finest = 0;

  constructor(gl: WebGL2RenderingContext, source: SnowSource, ready: () => void) {
    this.gl = gl;
    this.source = source;
    this.texture = createStack(gl, source.samples, ROOM);
    this.tiles = new Tiles<Fall>({
      atOnce: 4, room: ROOM, ready,
      load: async ({ zoom, x, y }) => {
        const numbers = await source.tile(zoom, x, y);
        return numbers && { numbers };
      },
      free: ({ layer }) => { if (layer !== undefined) this.layers.push(layer); },
    });
  }

  /** Whether some of what is asked for is on its way. */
  get waits() {
    return this.wanted.some((place) => this.tiles.awaits(place));
  }

  /** Asks for the snow of the tiles of the map. */
  want(tiles: Place[]) {
    const holding = (finest: number) => [...new Map(tiles.map((tile) => heldBy(tile, finest)).map((place) => [`${place.zoom}/${place.x}/${place.y}`, place])).values()];
    this.finest = this.source.finest;
    while (holding(this.finest).length > ROOM) this.finest--;
    this.wanted = holding(this.finest);
    this.tiles.want(this.wanted);
  }

  /** The finest snow that is there for a tile of the map, with its picture. */
  at(tile: Place) {
    const own = heldBy(tile, this.finest);
    for (let { zoom } = own; zoom >= 0; zoom--) {
      const place = heldBy(own, zoom);
      const fall = this.tiles.get(place);
      if (fall) return { ...place, layer: fall.layer ?? this.put(fall) };
    }
    return { ...tile, layer: this.tiles.awaits(own) ? NOTHING : UNKNOWN };
  }

  /** Gives a tile its picture. */
  private put(fall: Fall) {
    const { gl, source: { samples } } = this;
    const layer = this.layers.pop()!;
    sendAsIs(gl);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, samples, samples, 1, gl.RGBA, gl.FLOAT, fall.numbers!);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    Object.assign(fall, { layer, numbers: undefined });
    return layer;
  }

  free() {
    this.tiles.clear();
    this.gl.deleteTexture(this.texture);
  }
}

/** The snow under the view. That of another day only takes its place once it is there, so nothing blinks. */
export class Snow {
  private gl: WebGL2RenderingContext;
  private ready: () => void;
  private shown?: Snowpack;
  private next?: Snowpack;
  /** A shader needs something to read. */
  private empty: WebGLTexture;

  constructor(gl: WebGL2RenderingContext, ready: () => void) {
    this.gl = gl;
    this.ready = ready;
    this.empty = createStack(gl, 1, 1);
  }

  /** Changes what is laid, or takes it away. */
  lay(source: SnowSource | null) {
    this.next?.free();
    this.next = source ? new Snowpack(this.gl, source, this.ready) : undefined;
    if (!source || !this.shown) this.replace();
    this.ready();
  }

  private replace() {
    this.shown?.free();
    this.shown = this.next;
    this.next = undefined;
  }

  /** Says which tiles the map shows. */
  follow(tiles: Place[]) {
    this.shown?.want(tiles);
    this.next?.want(tiles);
    if (this.next && !this.next.waits) this.replace();
  }

  /** The snow of one of them, with its picture. */
  at = (tile: Place) => this.shown?.at(tile) ?? { ...tile, layer: NOTHING };

  /** What the shader needs besides the place of each tile. */
  get uniforms() {
    if (!this.shown) return { u_snow: this.empty };
    const { texture, source: { depths, white, inked, inks, steep, unknown } } = this.shown;
    return {
      u_snow: texture, u_snowDepths: depths, u_snowWhite: white, u_snowInked: inked, u_snowInks: inks.flatMap(toRgb),
      u_steepColor: toRgb(steep?.color ?? unknown), u_steepShare: steep?.share ?? 0, u_unknownColor: toRgb(unknown),
    };
  }
}
