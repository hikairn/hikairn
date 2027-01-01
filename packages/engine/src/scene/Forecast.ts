import { allHeldBy, heldBy, type Place } from "@hikairn/engine";
import { toRgb } from "./look.ts";
import { createTexture, sendLayer } from "./pictures.ts";
import { Relay } from "./Relay.ts";
import type { ForecastSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";

/**
 * Tiles kept on the graphics card, 0.5 MB each. A view that would need more of them reads coarser
 * ones.
 */
const ROOM = 16;
/**
 * How much of the ground is hidden by the last value of a layer, which comes from nothing at its
 * first one, then by a layer that shows at any value.
 */
const HIDES = { most: 0.85, always: 0.65 };
/** What a part of the way to the last value of a layer hides. */
export const hiddenAt = (part: number, { even, always }: Pick<ForecastSource, "even" | "always">) =>
  always ? HIDES.always : HIDES.most * (even ? part : Math.sqrt(part));
/** What can have other colors, as the shader counts it. */
const OTHERS = { none: 0, steep: 1, frozen: 2 };
/** In place of the picture of a tile: nothing to show, or nobody knows. */
const [NOTHING, UNKNOWN] = [-1, -2];

/**
 * Lays a layer of the forecast on what the map paints. What it says goes along a line with the
 * altitude, so each pixel gets that of its own ground. Some of it can have other colors: snow on
 * the slopes that are steep enough for avalanches, or what falls as snow.
 */
export const forecastShader = `
/**
 * For each sample: the value at the level of the sea, what each meter of altitude adds, the value
 * there, then 1 where all this is known.
 */
uniform highp sampler2DArray u_forecast;
/** The tile in the forecast that holds it: its corner, its width, then the picture of this forecast. */
uniform vec4 u_forecastPlace;
/** Width of the tile, in meters. */
uniform float u_tileMeters;
/** How far under and over a sample its line goes on, in meters. */
uniform vec2 u_forecastReach;
/** Whether it lies on the ground, and so never on water. */
uniform bool u_forecastOnLand;
/** Bright ground on this map, which all these colors darken. */
uniform vec3 u_snowColor;
uniform vec3 u_unknownColor;
/** Values from which it shows, then from which it looks the same. */
uniform vec2 u_forecastEnds;
/** Whether it changes as much with each unit between them, then whether it shows at any value. */
uniform bool u_forecastEven;
uniform bool u_forecastAlways;
/** Colors from the first value to the last. */
uniform vec3 u_forecastInks[4];
/**
 * Which ones have other colors, and these. For steep slopes, they go from an angle to another, in
 * degrees.
 */
uniform int u_others;
uniform vec3 u_otherInks[4];
uniform vec2 u_slopes;

const int STEEP = ${OTHERS.steep};
const int FROZEN = ${OTHERS.frozen};
/** Distance over which a slope is measured on each side, in meters, so that a rock is not one. */
const float ASIDE = 10.0;
/** How much of the ground is hidden by the last value, then by what shows at any value. */
const float HIDES = ${HIDES.most};
const float HIDES_ALWAYS = ${HIDES.always};
/**
 * Around the altitude where rain turns into snow, both can sheet, in meters. The forecast errs as
 * much.
 */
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

/**
 * Color of a part of the tile, which is also given by its piece of ground and its place there.
 * It also tells how much of the ground is hidden, as these colors must be read at night too.
 */
vec3 forecastOn(vec3 painted, vec2 part, vec2 inside, vec4 piece, float height, float water,
  out float hidden) {
  hidden = 0.0;
  if (u_forecastPlace.w == ${NOTHING}.0) return painted;
  vec2 samples = vec2(textureSize(u_forecast, 0));
  vec4 cell = u_forecastPlace.w < 0.0 ? vec4(0.0)
    : textureLod(
      u_forecast,
      vec3(
        ((u_forecastPlace.xy + part * u_forecastPlace.z) * (samples - 1.0) + 0.5) / samples,
        u_forecastPlace.w),
      0.0);
  float land = u_forecastOnLand ? 1.0 - water : 1.0;
  hidden = land * HIDES_ALWAYS;
  if (cell.a < 0.5) return mix(painted, u_unknownColor, hidden);
  float line = cell.r + cell.g * height;
  vec2 reach = abs(cell.g) * u_forecastReach;
  float value = clamp(line, cell.b - reach.x, cell.b + reach.y) / cell.a;
  float share;
  if (u_forecastEven) {
    share = clamp((value - u_forecastEnds.x) / (u_forecastEnds.y - u_forecastEnds.x), 0.0, 1.0);
  } else {
    // Twice as much is the same change, whether there is little or a lot.
    share = clamp(
      log(max(value, u_forecastEnds.x) / u_forecastEnds.x)
        / log(u_forecastEnds.y / u_forecastEnds.x), 0.0, 1.0);
  }
  // The same as hiddenAt.
  if (!u_forecastAlways) hidden = land * HIDES * (u_forecastEven ? share : sqrt(share));
  vec3 ink = inkAt(u_forecastInks, share);
  if (u_others == FROZEN)
    ink = mix(ink, inkAt(u_otherInks, share), smoothstep(-MIXED, MIXED, line / max(cell.g, 0.01)));
  if (hidden == 0.0) return painted;
  // On a dark map, the colors are darker too.
  vec3 color = mix(painted, u_snowColor * ink, hidden);
  if (u_others != STEEP || piece.w < 0.0) return color;
  float slope =
    slopeIn(inside * float(ACROSS), int(piece.w), u_tileMeters / (piece.z * float(ACROSS)));
  // Each color holds until a degree before the next one.
  float degree = 3.0 / (u_slopes.y - u_slopes.x);
  float step = degree * (slope - u_slopes.x);
  vec3 steep = u_snowColor
    * inkAt(u_otherInks, (floor(step) + smoothstep(1.0 - degree, 1.0, fract(step))) / 3.0);
  return mix(color, mix(painted, steep, HIDES_ALWAYS),
    land * smoothstep(u_slopes.x - 1.0, u_slopes.x, slope));
}`;

/** Forecast of a tile, then its picture once it is on the graphics card. */
interface Sheet {
  numbers?: Float32Array;
  layer?: number;
}

const createStack = (gl: WebGL2RenderingContext, size: number, layers: number) =>
  createTexture(gl, [size, size], { format: gl.RGBA16F, layers });

/** The forecast of a source on the graphics card. */
class Sheets {
  readonly texture: WebGLTexture;
  readonly source: ForecastSource;
  private gl: WebGL2RenderingContext;
  private tiles: Tiles<Sheet>;
  private layers = Array.from({ length: ROOM }, (_, layer) => layer);
  /** Finest zoom of what is asked for. */
  private finest = 0;

  constructor(gl: WebGL2RenderingContext, source: ForecastSource, ready: () => void) {
    this.gl = gl;
    this.source = source;
    this.texture = createStack(gl, source.samples, ROOM);
    this.tiles = new Tiles<Sheet>({
      turn: "forecast",
      room: ROOM,
      widest: 0,
      ready,
      load: async ({ zoom, x, y }) => {
        const numbers = await source.tile(zoom, x, y);
        return numbers && { numbers };
      },
      free: ({ layer }) => {
        if (layer !== undefined) this.layers.push(layer);
      },
    });
  }

  /** Whether some of what is asked for is on its way. */
  get waits() {
    return this.tiles.waiting;
  }

  /** Asks for the forecast of the tiles of the map. */
  want(tiles: Place[]) {
    this.finest = this.source.finest;
    let wanted = allHeldBy(tiles, this.finest);
    while (wanted.length >= ROOM) wanted = allHeldBy(tiles, --this.finest);
    this.tiles.want(wanted);
  }

  /** The finest forecast that is there for a tile of the map, with its picture. */
  at(tile: Place) {
    const own = heldBy(tile, this.finest);
    const found = this.tiles.holding(own);
    if (found) return { ...found, layer: found.value.layer ?? this.put(found.value) };
    return { ...tile, layer: this.tiles.awaits(own) ? NOTHING : UNKNOWN };
  }

  /** Gives a tile its picture. */
  private put(sheet: Sheet) {
    const {
      gl,
      source: { samples },
    } = this;
    const layer = this.layers.pop()!;
    sendLayer(gl, this.texture, layer, samples, gl.RGBA, sheet.numbers!);
    Object.assign(sheet, { layer, numbers: undefined });
    return layer;
  }

  free() {
    this.tiles.clear();
    this.gl.deleteTexture(this.texture);
  }
}

/** The layer of the forecast under the view. */
export class Forecast {
  private gl: WebGL2RenderingContext;
  private ready: () => void;
  private sheets = new Relay<Sheets>();
  /** A shader needs something to read. */
  private empty: WebGLTexture;

  constructor(gl: WebGL2RenderingContext, ready: () => void) {
    this.gl = gl;
    this.ready = ready;
    this.empty = createStack(gl, 1, 1);
  }

  /** Changes what is laid, or takes it away. */
  lay(source: ForecastSource | null) {
    this.sheets.lay(source ? new Sheets(this.gl, source, this.ready) : undefined);
    this.ready();
  }

  /** Says which tiles the map shows. */
  follow(tiles: Place[]) {
    this.sheets.follow((sheets) => sheets.want(tiles));
  }

  /** The forecast of one of them, with its picture. */
  at = (tile: Place) => this.sheets.shown?.at(tile) ?? { ...tile, layer: NOTHING };

  /** What the shader needs besides the place of each tile. */
  get uniforms() {
    const { shown } = this.sheets;
    if (!shown) return { u_forecast: this.empty };
    const {
      texture,
      source: {
        ends,
        even = false,
        always = false,
        reach,
        onLand = false,
        inks,
        steep,
        frozen,
        unknown,
      },
    } = shown;
    const others = steep?.inks ?? frozen;
    return {
      u_forecast: texture,
      u_forecastEnds: ends,
      u_forecastEven: even,
      u_forecastAlways: always,
      u_forecastReach: reach,
      u_forecastOnLand: onLand,
      u_forecastInks: inks.flatMap(toRgb),
      u_unknownColor: toRgb(unknown),
      u_others: steep ? OTHERS.steep : frozen ? OTHERS.frozen : OTHERS.none,
      ...(others && { u_otherInks: others.flatMap(toRgb) }),
      ...(steep && { u_slopes: steep.slopes }),
    };
  }
}
