import { heldBy, type Place } from "@hikairn/engine";
import { toRgb } from "./look.ts";
import { createTexture, sendAsIs } from "./pictures.ts";
import type { ForecastSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";

/** Tiles kept on the graphics card, 0.5 MB each. A view that would need more of them reads coarser ones. */
const ROOM = 16;
/** What can have other colors, as the shader counts it. */
const OTHERS = { none: 0, steep: 1, frozen: 2 };
/** In place of the picture of a tile: nothing to show, or nobody knows. */
const [NOTHING, UNKNOWN] = [-1, -2];

/**
 * Lays a layer of the forecast on what the map paints. What it says goes along a line with the altitude, so each pixel gets that of its own ground.
 * Some of it can have other colors: snow on the slopes that are steep enough for avalanches, or what falls as snow rather than as rain.
 */
export const forecastShader = `
/** For each sample: the value at the level of the sea, what each meter of altitude adds, the least value, then 1 where all this is known. */
uniform highp sampler2DArray u_forecast;
/** The tile in the forecast that holds it: its corner, its width, then the picture of this forecast. */
uniform vec4 u_forecastPlace;
/** Width of the tile, in meters. */
uniform float u_tileMeters;
/** How far over the least value its line goes on, in meters, or less than 0 when there is no end. */
uniform float u_forecastReach;
/** Bright ground on this map, which all these colors darken. */
uniform vec3 u_snowColor;
uniform vec3 u_unknownColor;
/** Values from which it shows, then from which it looks the same. */
uniform vec2 u_forecastEnds;
/** From the first value to the last: how much of the ground is hidden, then the colors. */
uniform vec2 u_forecastHides;
uniform vec3 u_forecastInks[4];
/** Which ones have other colors, and these. For steep slopes, they go from an angle to another, in degrees. */
uniform int u_others;
uniform vec3 u_otherInks[4];
uniform vec2 u_slopes;

const int STEEP = ${OTHERS.steep};
const int FROZEN = ${OTHERS.frozen};
/** Distance over which a slope is measured on each side, in meters, so that a rock is not one. */
const float ASIDE = 10.0;
/** How much of the ground is hidden on steep slopes, then where nobody knows. */
const vec2 HIDES = vec2(0.5, 0.55);
/** Around the altitude where rain turns into snow, both can sheet, in meters. The forecast errs as much. */
const float MIXED = 200.0;

/** One of four colors in a row, or between two of them. */
vec3 inkAt(vec3 inks[4], float part) {
  float place = clamp(part, 0.0, 1.0) * 3.0;
  int ink = min(int(place), 2);
  return mix(inks[ink], inks[ink + 1], place - float(ink));
}

/** Slope in degrees around a pixel of a piece, whose pixels are so many meters wide. */
float slopeIn(vec2 pixel, int layer, float meters) {
  float aside = max(ASIDE / meters, 1.0);
  // Nothing is read beyond the sides of the piece, so the slope is that of what is left.
  vec2 least = max(pixel - aside, 0.5);
  vec2 most = min(pixel + aside, float(ACROSS) - 0.5);
  vec2 rise = vec2(
    heightIn(vec2(most.x, pixel.y), layer) - heightIn(vec2(least.x, pixel.y), layer),
    heightIn(vec2(pixel.x, most.y), layer) - heightIn(vec2(pixel.x, least.y), layer));
  return degrees(atan(length(rise / (most - least)) / meters));
}

/** Color of a part of the tile, which is also given by its piece of ground and its place there. Nothing changes where there is water. */
vec3 forecastOn(vec3 painted, vec2 part, vec2 inside, vec4 piece, float height, float water) {
  if (u_forecastPlace.w == ${NOTHING}.0) return painted;
  vec2 samples = vec2(textureSize(u_forecast, 0));
  vec4 cell = u_forecastPlace.w < 0.0 ? vec4(0.0) : textureLod(u_forecast, vec3(((u_forecastPlace.xy + part * u_forecastPlace.z) * (samples - 1.0) + 0.5) / samples, u_forecastPlace.w), 0.0);
  float land = 1.0 - water;
  if (cell.a < 0.5) return mix(painted, u_unknownColor, land * HIDES.y);
  float line = cell.r + cell.g * height;
  float value = max(line, cell.b);
  if (u_forecastReach >= 0.0) value = min(value, cell.b + cell.g * u_forecastReach);
  value /= cell.a;
  land *= smoothstep(0.85, 1.15, value / u_forecastEnds.x);
  if (land == 0.0) return painted;
  // Twice as much is the same change, whether there is little or a lot.
  float share = clamp(log(value / u_forecastEnds.x) / log(u_forecastEnds.y / u_forecastEnds.x), 0.0, 1.0);
  vec3 ink = inkAt(u_forecastInks, share);
  if (u_others == FROZEN) ink = mix(ink, inkAt(u_otherInks, share), smoothstep(-MIXED, MIXED, line / max(cell.g, 0.01)));
  // On a dark map, the colors are darker too.
  vec3 color = mix(painted, u_snowColor * ink, land * mix(u_forecastHides.x, u_forecastHides.y, share));
  if (u_others != STEEP || piece.w < 0.0) return color;
  float slope = slopeIn(inside * float(ACROSS), int(piece.w), u_tileMeters / (piece.z * float(ACROSS)));
  vec3 steep = u_snowColor * inkAt(u_otherInks, (slope - u_slopes.x) / (u_slopes.y - u_slopes.x));
  return mix(color, mix(painted, steep, HIDES.x), land * smoothstep(u_slopes.x - 1.0, u_slopes.x, slope));
}`;

/** Forecast of a tile, then its picture once it is on the graphics card. */
interface Sheet {
  numbers?: Float32Array;
  layer?: number;
}

const createStack = (gl: WebGL2RenderingContext, size: number, layers: number) => createTexture(gl, [size, size], { format: gl.RGBA16F, layers });

/** The forecast of a source on the graphics card. */
class Sheets {
  readonly texture: WebGLTexture;
  readonly source: ForecastSource;
  private gl: WebGL2RenderingContext;
  private tiles: Tiles<Sheet>;
  private layers = Array.from({ length: ROOM }, (_, layer) => layer);
  /** What is asked for, and its finest zoom. */
  private wanted: Place[] = [];
  private finest = 0;

  constructor(gl: WebGL2RenderingContext, source: ForecastSource, ready: () => void) {
    this.gl = gl;
    this.source = source;
    this.texture = createStack(gl, source.samples, ROOM);
    this.tiles = new Tiles<Sheet>({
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

  /** Asks for the forecast of the tiles of the map. */
  want(tiles: Place[]) {
    const holding = (finest: number) => [...new Map(tiles.map((tile) => heldBy(tile, finest)).map((place) => [`${place.zoom}/${place.x}/${place.y}`, place])).values()];
    this.finest = this.source.finest;
    while (holding(this.finest).length > ROOM) this.finest--;
    this.wanted = holding(this.finest);
    this.tiles.want(this.wanted);
  }

  /** The finest forecast that is there for a tile of the map, with its picture. */
  at(tile: Place) {
    const own = heldBy(tile, this.finest);
    for (let { zoom } = own; zoom >= 0; zoom--) {
      const place = heldBy(own, zoom);
      const sheet = this.tiles.get(place);
      if (sheet) return { ...place, layer: sheet.layer ?? this.put(sheet) };
    }
    return { ...tile, layer: this.tiles.awaits(own) ? NOTHING : UNKNOWN };
  }

  /** Gives a tile its picture. */
  private put(sheet: Sheet) {
    const { gl, source: { samples } } = this;
    const layer = this.layers.pop()!;
    sendAsIs(gl);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, samples, samples, 1, gl.RGBA, gl.FLOAT, sheet.numbers!);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    Object.assign(sheet, { layer, numbers: undefined });
    return layer;
  }

  free() {
    this.tiles.clear();
    this.gl.deleteTexture(this.texture);
  }
}

/** The layer of the forecast under the view. Another one, or another time, only takes its place once it is there, so nothing blinks. */
export class Forecast {
  private gl: WebGL2RenderingContext;
  private ready: () => void;
  private shown?: Sheets;
  private next?: Sheets;
  /** A shader needs something to read. */
  private empty: WebGLTexture;

  constructor(gl: WebGL2RenderingContext, ready: () => void) {
    this.gl = gl;
    this.ready = ready;
    this.empty = createStack(gl, 1, 1);
  }

  /** Changes what is laid, or takes it away. */
  lay(source: ForecastSource | null) {
    this.next?.free();
    this.next = source ? new Sheets(this.gl, source, this.ready) : undefined;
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

  /** The forecast of one of them, with its picture. */
  at = (tile: Place) => this.shown?.at(tile) ?? { ...tile, layer: NOTHING };

  /** What the shader needs besides the place of each tile. */
  get uniforms() {
    if (!this.shown) return { u_forecast: this.empty };
    const { texture, source: { ends, reach = -1, hides, inks, steep, frozen, unknown } } = this.shown;
    const others = steep?.inks ?? frozen;
    return {
      u_forecast: texture, u_forecastEnds: ends, u_forecastReach: reach, u_forecastHides: hides, u_forecastInks: inks.flatMap(toRgb), u_unknownColor: toRgb(unknown),
      u_others: steep ? OTHERS.steep : frozen ? OTHERS.frozen : OTHERS.none, ...(others && { u_otherInks: others.flatMap(toRgb) }), ...(steep && { u_slopes: steep.slopes }),
    };
  }
}
