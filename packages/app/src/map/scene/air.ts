import * as twgl from "twgl.js";
import { ceilingShader, groundShader, sunShader } from "./groundShaders.ts";
import { createTable, deleteTable, fillTable, type Table } from "./pictures.ts";
import { square } from "./square.ts";
import { placeShader, type View } from "./view.ts";

/** Sizes of the tables, in pixels. */
const CLEAR = [256, 64] as const;
const GLOW = [32, 32] as const;
const SKY_LIGHT = [64, 32] as const;
const SKY = [192, 256] as const;
/** The air in front of the ground is kept in a box of cells: across the screen, then away from the eye. */
const SIDE = 32;
const SLICES = 32;

/** Altitudes of the sun in the table of the light of the sky, in degrees. Below, it is night. */
const LOWEST = -18;
const HIGHEST = 90;
/** Greatest height of the ground in that table, in metres. */
const SUMMIT = 9000;
/** Height at which the usual light is measured, in metres. */
const USUAL_HEIGHT = 1000;
/** How much the eye gets used to a weaker light: 1 would hide the evening. */
const ADAPTATION = 0.75;

const float = (value: number) => value.toFixed(1);

/**
 * What the air does to light. This is the model of Unreal Engine, by Sébastien Hillaire: "A Scalable and Production Ready
 * Sky and Atmosphere Rendering Technique", 2020. Its tables hold for any place, any hour and any height, so they are computed once.
 */
export const airShader = `
/** Light scattered per metre at sea level, summed over the spectrum for the red, green and blue of a screen. Molecules scatter blue the most. Dust and water scatter every colour, mostly forward, and absorb a little: over the whole height of the air, they stop 5 % of the light, as on a clear day in the mountains. */
const vec3 MOLECULES = vec3(7.1e-6, 13.8e-6, 33.1e-6);
const float HAZE = 3.9e-5;
const float HAZE_LOST = 4.2e-5;
/** Ozone absorbs orange the most, hence the blue hour. */
const vec3 OZONE = vec3(3.06e-6, 1.69e-6, 0.0);
/** Heights over which molecules, then haze, get rarer. */
const vec2 THINNING = vec2(8000.0, 1200.0);
const float TOP = 80000.0;

uniform sampler2D u_clearTable;
uniform sampler2D u_glowTable;
uniform sampler2D u_skyLightTable;
/** Light of the sun before it crosses the air. */
uniform vec3 u_sunOutside;
uniform float u_exposure;

/** Light of the moon spread by the sky. It comes from everywhere, so a night has no shadow. */
const vec3 MOONLIGHT = vec3(0.035, 0.045, 0.07);

/** Place of a value from 0 to 1 in a table, whose ends are the middle of its first and last pixels. */
vec2 inTable(vec2 place, vec2 size) { return (clamp(place, 0.0, 1.0) * (size - 1.0) + 0.5) / size; }

/** Distance to the horizon at sea level. */
float toHorizon(float height) { return sqrt(height * (2.0 * EARTH_RADIUS + height)); }

/** How far up a line that touches the horizon goes, which is down. */
float horizonAt(float height) { return -toHorizon(height) / (EARTH_RADIUS + height); }

float toTop(float height, float rise) {
  float along = (EARTH_RADIUS + height) * rise;
  return sqrt(max(along * along + (TOP - height) * (2.0 * EARTH_RADIUS + TOP + height), 0.0)) - along;
}

vec2 clearPlace(float height, float rise) {
  float horizon = toHorizon(height);
  float longest = toHorizon(TOP);
  float shortest = TOP - height;
  return vec2((toTop(height, rise) - shortest) / (horizon + longest - shortest), horizon / longest);
}

/** Share of the light of the sun that reaches some height. */
vec3 sunThrough(float height, float rise) {
  float inside = clamp(height, 0.0, TOP);
  float horizon = horizonAt(inside);
  // The sun is a disc, which the Earth hides little by little.
  return smoothstep(-0.005, 0.005, rise - horizon) * textureLod(u_clearTable, inTable(clearPlace(inside, max(rise, horizon)), vec2(${CLEAR})), 0.0).rgb;
}

/** Light that has already been scattered several times. */
vec3 glowAt(float height, float rise) { return textureLod(u_glowTable, inTable(vec2(rise * 0.5 + 0.5, height / TOP), vec2(${GLOW})), 0.0).rgb; }

/** Light of the sun on a slope that faces it, 1 being open flat ground in the usual light. */
vec3 sunLight(float height, vec3 sun) { return u_sunOutside * u_exposure * sunThrough(height, sun.z); }

/** Light of the whole sky on flat ground. */
vec3 skyLight(float height, vec3 sun) {
  float altitude = (degrees(asin(clamp(sun.z, -1.0, 1.0))) - ${float(LOWEST)}) / ${float(HIGHEST - LOWEST)};
  vec2 place = inTable(vec2(altitude, clamp(height, 0.0, ${float(SUMMIT)}) / ${float(SUMMIT)}), vec2(${SKY_LIGHT[0]}, ${SKY_LIGHT[1] / 2}));
  vec3 light = u_sunOutside * u_exposure * textureLod(u_skyLightTable, vec2(place.x, place.y * 0.5), 0.0).rgb;
  // The eye gets used to the blue of the shade, and sees less of it than there is.
  return mix(vec3(dot(light, vec3(0.21, 0.72, 0.07))), light, 0.5) + MOONLIGHT;
}`;

/** Follows a line through the air. A shader that uses it says where the sun shines. */
const lineShader = `
struct Air {
  /** Light it sends to the eye, for a sun of 1. */
  vec3 light;
  /** Share of what is behind that still gets through. */
  vec3 clear;
};

/** Share of the sun that gets to a point of the line. */
float sunInAir(float away, float height);

float heightAlong(float height, float rise, float away) {
  float radius = EARTH_RADIUS + height;
  float added = away * (away + 2.0 * radius * rise);
  return max(height + added / (sqrt(max(radius * radius + added, 0.0)) + radius), 0.0);
}

/** Average density between two heights, exact as long as the height changes evenly. */
float density(float from, float to, float thinning) {
  float change = (to - from) / thinning;
  return exp(-from / thinning) * (abs(change) < 0.001 ? 1.0 : (1.0 - exp(-change)) / change);
}

struct Medium {
  /** Densities of molecules and of haze, compared to sea level. */
  vec2 amounts;
  vec3 scattered;
  vec3 lost;
};

/** The air of a step, from one height to another. */
Medium airBetween(float from, float to) {
  vec2 amounts = vec2(density(from, to, THINNING.x), density(from, to, THINNING.y));
  float ozone = max(1.0 - abs(0.5 * (from + to) - 25000.0) / 15000.0, 0.0);
  return Medium(amounts, MOLECULES * amounts.x + HAZE * amounts.y, MOLECULES * amounts.x + HAZE_LOST * amounts.y + OZONE * ozone);
}

/** \`towards\` is the cosine of the angle with the sun, and \`share\` how much of the air counts. */
Air airAlong(float height, float rise, float from, float to, int steps, float share, float towards, vec3 sun) {
  const float SPREAD = 0.8;
  float molecules = 3.0 / (16.0 * PI) * (1.0 + towards * towards);
  float haze = 3.0 / (8.0 * PI) * (1.0 - SPREAD * SPREAD) * (1.0 + towards * towards)
    / ((2.0 + SPREAD * SPREAD) * pow(1.0 + SPREAD * SPREAD - 2.0 * SPREAD * towards, 1.5));
  Air air = Air(vec3(0.0), vec3(1.0));
  float size = (to - from) / float(steps);
  float before = heightAlong(height, rise, from);
  for (int i = 0; i < steps; i++) {
    float middle = from + (float(i) + 0.5) * size;
    float at = heightAlong(height, rise, middle);
    float after = heightAlong(height, rise, middle + 0.5 * size);
    Medium medium = airBetween(before, after);
    before = after;
    float sunRise = ((EARTH_RADIUS + height) * sun.z + middle * towards) / (EARTH_RADIUS + at);
    vec3 light = sunInAir(middle, at) * sunThrough(at, sunRise) * (MOLECULES * medium.amounts.x * molecules + HAZE * medium.amounts.y * haze) + glowAt(at, sunRise) * medium.scattered;
    vec3 clear = exp(-medium.lost * size * share);
    air.light += air.clear * light * (1.0 - clear) / medium.lost;
    air.clear *= clear;
  }
  return air;
}`;

const target = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
layout(location = 0) out vec4 colour;`;

/** What is left of the light that crosses the air up to space. */
const clearShader = `${target}
${placeShader}
${airShader}
${lineShader}
float sunInAir(float away, float height) { return 0.0; }

void main() {
  vec2 place = (gl_FragCoord.xy - 0.5) / (vec2(${CLEAR}) - 1.0);
  float longest = toHorizon(TOP);
  float horizon = place.y * longest;
  float height = horizon * horizon / (sqrt(EARTH_RADIUS * EARTH_RADIUS + horizon * horizon) + EARTH_RADIUS);
  float shortest = TOP - height;
  float distance = shortest + place.x * (horizon + longest - shortest);
  float rise = distance == 0.0 ? 1.0 : clamp((longest * longest - horizon * horizon - distance * distance) / (2.0 * (EARTH_RADIUS + height) * distance), -1.0, 1.0);
  colour = vec4(airAlong(height, rise, 0.0, distance, 64, 1.0, 0.0, vec3(0.0, 0.0, 1.0)).clear, 1.0);
}`;

/** Light scattered twice or more, as if it came from everywhere. Each time gives the same share of the one before, so the sum is known. */
const glowShader = `${target}
${placeShader}
${airShader}
${lineShader}
float sunInAir(float away, float height) { return 1.0; }

/** Share of the light that the ground sends back. */
const float GROUND = 0.3;

void main() {
  vec2 place = (gl_FragCoord.xy - 0.5) / (vec2(${GLOW}) - 1.0);
  float height = place.y * TOP;
  float sunRise = place.x * 2.0 - 1.0;
  vec3 sun = vec3(sqrt(1.0 - sunRise * sunRise), 0.0, sunRise);
  vec3 once = vec3(0.0);
  vec3 kept = vec3(0.0);
  const int SIDES = 8;
  const int STEPS = 20;
  for (int i = 0; i < SIDES * SIDES; i++) {
    float turn = 2.0 * PI * (float(i % SIDES) + 0.5) / float(SIDES);
    float rise = 1.0 - 2.0 * (float(i / SIDES) + 0.5) / float(SIDES);
    vec3 ray = vec3(vec2(cos(turn), sin(turn)) * sqrt(1.0 - rise * rise), rise);
    float towards = dot(ray, sun);
    float radius = EARTH_RADIUS + height;
    bool down = rise < horizonAt(height);
    float end = down ? -radius * rise - sqrt(max(radius * radius * rise * rise - height * (2.0 * EARTH_RADIUS + height), 0.0)) : toTop(height, rise);
    float size = end / float(STEPS);
    vec3 clear = vec3(1.0);
    float before = height;
    for (int step = 0; step < STEPS; step++) {
      float middle = (float(step) + 0.5) * size;
      float at = heightAlong(height, rise, middle);
      float after = heightAlong(height, rise, middle + 0.5 * size);
      Medium medium = airBetween(before, after);
      before = after;
      vec3 through = exp(-medium.lost * size);
      vec3 gathered = clear * medium.scattered * (1.0 - through) / medium.lost;
      once += gathered * sunThrough(at, (radius * sunRise + middle * towards) / (EARTH_RADIUS + at)) / (4.0 * PI);
      kept += gathered;
      clear *= through;
    }
    if (down) {
      float there = (radius * sunRise + end * towards) / EARTH_RADIUS;
      once += clear * sunThrough(0.0, there) * max(there, 0.0) * GROUND / PI;
    }
  }
  float count = float(SIDES * SIDES);
  colour = vec4(once / count / (1.0 - kept / count), 1.0);
}`;

/** Light of the sky on flat ground, by altitude of the sun and height. The upper half adds the sun. */
const skyLightShader = `${target}
${placeShader}
${airShader}
${lineShader}
float sunInAir(float away, float height) { return 1.0; }

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  const int ROWS = ${SKY_LIGHT[1] / 2};
  float altitude = radians(${float(LOWEST)} + float(pixel.x) / ${float(SKY_LIGHT[0] - 1)} * ${float(HIGHEST - LOWEST)});
  float height = float(pixel.y % ROWS) / float(ROWS - 1) * ${float(SUMMIT)};
  vec3 sun = vec3(cos(altitude), 0.0, sin(altitude));
  vec3 light = vec3(0.0);
  const int SIDES = 8;
  for (int i = 0; i < SIDES * SIDES; i++) {
    float turn = 2.0 * PI * (float(i % SIDES) + 0.5) / float(SIDES);
    // Spread so that each direction gives the same share of the light of flat ground.
    float rise = sqrt((float(i / SIDES) + 0.5) / float(SIDES));
    vec3 ray = vec3(vec2(cos(turn), sin(turn)) * sqrt(1.0 - rise * rise), rise);
    light += airAlong(height, rise, 0.0, toTop(height, rise), 16, 1.0, dot(ray, sun), sun).light;
  }
  light *= PI / float(SIDES * SIDES);
  if (pixel.y >= ROWS) light += sunThrough(height, sun.z) * max(sun.z, 0.0);
  colour = vec4(light, 1.0);
}`;

/** Where the eye is, and what the tables of a view cover. */
const eyeShader = `
/** Turns a place of the screen, from -1 to 1, into a direction: east, south and up under the eye. */
uniform mat3 u_rays;
uniform vec2 u_eyePlace;
uniform float u_eyeHeight;
/** Height of the ground in the middle of the view. */
uniform float u_groundHeight;

/** Angles over the horizontal where the sky starts and ends. */
vec2 skyEnds(float height) {
  float low = -atan(toHorizon(height), EARTH_RADIUS);
  return vec2(low, height < TOP ? 0.5 * PI : -acos((EARTH_RADIUS + TOP) / (EARTH_RADIUS + height)));
}

/** Distances between which the air counts along a line, from its entry in the air to the ground. */
vec2 airEnds(float height, float rise) {
  if (height < TOP) return vec2(0.0, toHorizon(max(height, 0.0)) + 340000.0);
  float radius = EARTH_RADIUS + height;
  float closest = -radius * rise;
  float inside = closest * closest - height * (2.0 * EARTH_RADIUS + height);
  float entry = closest - sqrt(max(inside + TOP * (2.0 * EARTH_RADIUS + TOP), 0.0));
  return vec2(entry, max(closest - sqrt(max(inside, 0.0)), entry + 1.0));
}`;

/** The sky by direction, seen from the eye in the lower half and from the ground in the upper one. */
const skyShader = `${target}
${placeShader}
${airShader}
${lineShader}
${eyeShader}
${sunShader}
float sunInAir(float away, float height) { return 1.0; }

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  const int ROWS = ${SKY[1] / 2};
  float height = max(pixel.y < ROWS ? u_eyeHeight : u_groundHeight, 0.0);
  vec2 place = vec2(pixel.x, pixel.y % ROWS) / vec2(${SKY[0] - 1}, ROWS - 1);
  vec2 ends = skyEnds(height);
  float angle = mix(ends.x, ends.y, place.y * place.y);
  float facing = 1.0 - 2.0 * place.x * place.x;
  vec3 sun = sunAt(u_eyePlace);
  float flatPart = sqrt(max(1.0 - sun.z * sun.z, 0.0));
  float rise = sin(angle);
  float towards = cos(angle) * flatPart * facing + rise * sun.z;
  float radius = EARTH_RADIUS + height;
  float from = height < TOP ? 0.0 : airEnds(height, rise).x;
  float to = height < TOP ? toTop(height, rise) : -2.0 * radius * rise - from;
  colour = vec4(airAlong(height, rise, from, to, 32, 1.0, towards, sun).light, 1.0);
}`;

/** The air between the eye and the ground, cell by cell: its light in the lower half, and what gets through it in the upper one. Mountains keep the sun from the air behind them. */
const boxShader = `${target}
${groundShader}
${ceilingShader}
${airShader}
${lineShader}
${eyeShader}
${sunShader}
uniform float u_round;
uniform float u_level;
uniform float u_metres;
uniform float u_reach;
vec3 ray;

float sunInAir(float away, float height) {
  if (u_round == 1.0) return 1.0;
  float level = max(u_level + log2(max(away, 1.0) / u_metres / u_reach), 0.0);
  float shaded = height - ceilingAt(u_eyePlace + ray.xy * away / u_metres, int(level));
  return mix(smoothstep(-150.0, 150.0, shaded), 1.0, u_round);
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 screen = vec2(pixel % ${SIDE}) / ${float(SIDE - 1)};
  bool light = pixel.y < ${SIDE};
  int slice = pixel.x / ${SIDE};
  ray = normalize(u_rays * vec3(screen * 2.0 - 1.0, 1.0));
  float height = max(u_eyeHeight, 0.0);
  // From space, the cells beyond the edge of the Earth take its air, as those inside are blended with them.
  if (height > TOP) ray = vec3(normalize(ray.xy) * sqrt(1.0 - pow(min(ray.z, horizonAt(height)), 2.0)), min(ray.z, horizonAt(height)));
  vec2 ends = airEnds(height, ray.z);
  float part = float(slice + 1) / ${float(SLICES)};
  float to = mix(ends.x, ends.y, part * part);
  vec3 sun = sunAt(u_eyePlace);
  // Photos were taken through the air above, so only the rest of the way counts.
  float rise = ((EARTH_RADIUS + height) * ray.z + to) / (EARTH_RADIUS + heightAlong(height, ray.z, to));
  Air air = airAlong(height, ray.z, ends.x, to, 6 + slice / 2, 1.0 - min(abs(rise), 1.0), dot(ray, sun), sun);
  colour = vec4(light ? air.light : air.clear, 1.0);
}`;

/** Reads the tables of the view. */
export const skyAndAirShader = `
${eyeShader}
uniform sampler2D u_sky;
uniform sampler2D u_air;
/** Light of the air and of the sky, as the dark map shows a night. */
uniform float u_airShown;

/** Light of the sky in a direction, from the eye or from the ground. */
vec3 skySeen(vec3 ray, vec3 sun, bool fromEye) {
  vec2 ends = skyEnds(max(fromEye ? u_eyeHeight : u_groundHeight, 0.0));
  float up = sqrt(clamp((asin(clamp(ray.z, -1.0, 1.0)) - ends.x) / (ends.y - ends.x), 0.0, 1.0));
  vec2 sides = vec2(length(ray.xy), length(sun.xy));
  float facing = min(sides.x, sides.y) < 0.0001 ? 0.0 : clamp(dot(ray.xy, sun.xy) / sides.x / sides.y, -1.0, 1.0);
  vec2 place = inTable(vec2(sqrt(0.5 - 0.5 * facing), up), vec2(${SKY[0]}, ${SKY[1] / 2}));
  // Beyond the air, there is nothing.
  float inside = ray.z > sin(ends.y) && ends.y < 0.0 ? 0.0 : 1.0;
  vec3 light = textureLod(u_sky, vec2(place.x, (place.y + (fromEye ? 0.0 : 1.0)) * 0.5), 0.0).rgb * u_sunOutside * u_exposure * PI;
  // Up in space, the moon has no air to light.
  return (light + MOONLIGHT * exp(-u_eyeHeight / THINNING.x)) * inside * u_airShown;
}

/** Adds the air between the eye and what it sees at some distance. */
vec3 throughAir(vec3 light, vec2 screen, float distance) {
  vec3 ray = normalize(u_rays * vec3(screen * 2.0 - 1.0, 1.0));
  vec2 ends = airEnds(max(u_eyeHeight, 0.0), ray.z);
  float cell = sqrt(clamp((distance - ends.x) / (ends.y - ends.x), 0.0, 1.0)) * ${float(SLICES)} - 1.0;
  float first = floor(cell);
  vec2 place = (screen * ${float(SIDE - 1)} + 0.5) / ${float(SIDE)};
  vec2 near = vec2((place.x + max(first, 0.0)) / ${float(SLICES)}, place.y);
  vec2 far = vec2((place.x + min(first + 1.0, ${float(SLICES - 1)})) / ${float(SLICES)}, place.y);
  const vec2 LIGHT = vec2(1.0, 0.5);
  const vec2 CLEAR = vec2(0.0, 0.5);
  // Before the first cell, there is no air yet.
  float some = first < 0.0 ? 0.0 : 1.0;
  vec3 added = mix(textureLod(u_air, near * LIGHT, 0.0).rgb * some, textureLod(u_air, far * LIGHT, 0.0).rgb, cell - first);
  vec3 clear = mix(mix(vec3(1.0), textureLod(u_air, near * LIGHT + CLEAR, 0.0).rgb, some), textureLod(u_air, far * LIGHT + CLEAR, 0.0).rgb, cell - first);
  return light * clear + added * u_sunOutside * u_exposure * PI * u_airShown;
}`;

const brightness = ([red, green, blue]: number[]) => 0.21 * red + 0.72 * green + 0.07 * blue;

/** The air of the whole scene: tables that never change, then those of each view. */
export class Air {
  private gl: WebGL2RenderingContext;
  private clear: Table;
  private glow: Table;
  private skyLight: Table;
  private sky: Table;
  private box: Table;
  private skyProgram: twgl.ProgramInfo;
  private boxProgram: twgl.ProgramInfo;
  /** Light of open flat ground, by altitude of the sun. */
  private flat: number[][] = [];
  /** Light of the sun before it crosses the air, so that open flat ground gets 1 in the usual light. */
  private sunOutside: number[];
  private usual: number[];

  constructor(gl: WebGL2RenderingContext, usualAltitude: number) {
    this.gl = gl;
    this.clear = createTable(gl, CLEAR);
    this.glow = createTable(gl, GLOW);
    this.skyLight = createTable(gl, SKY_LIGHT);
    this.sky = createTable(gl, SKY);
    this.box = createTable(gl, [SIDE * SLICES, SIDE * 2]);
    for (const [table, shader, uniforms] of [
      [this.clear, clearShader, {}],
      [this.glow, glowShader, { u_clearTable: this.clear.texture }],
      [this.skyLight, skyLightShader, { u_clearTable: this.clear.texture, u_glowTable: this.glow.texture }],
    ] as const) {
      const program = this.createProgram(shader);
      fillTable(gl, table, program, uniforms);
      gl.deleteProgram(program.program);
    }
    this.skyProgram = this.createProgram(skyShader);
    this.boxProgram = this.createProgram(boxShader);

    const [width, rows] = SKY_LIGHT;
    const pixels = new Float32Array(width * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyLight.framebuffer);
    gl.readPixels(0, rows / 2 + Math.round((USUAL_HEIGHT / SUMMIT) * (rows / 2 - 1)), width, 1, gl.RGBA, gl.FLOAT, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.flat = Array.from({ length: width }, (_, i) => [...pixels.subarray(i * 4, i * 4 + 3)]);
    this.usual = this.flatAt(usualAltitude);
    this.sunOutside = this.usual.map((value) => 1 / value);
  }

  private flatAt(altitude: number) {
    const place = Math.min(1, Math.max(0, (altitude - LOWEST) / (HIGHEST - LOWEST))) * (this.flat.length - 1);
    const first = Math.min(Math.floor(place), this.flat.length - 2);
    return this.flat[first].map((value, i) => value + (this.flat[first + 1][i] - value) * (place - first));
  }

  /** The eye opens as the light fades. */
  exposureAt = (altitude: number) => (brightness(this.flatAt(altitude)) / brightness(this.usual) + 1e-4) ** -ADAPTATION;

  /** What shaders need to know of the light, whatever the view. */
  uniforms = () => ({ u_clearTable: this.clear.texture, u_glowTable: this.glow.texture, u_skyLightTable: this.skyLight.texture, u_sunOutside: this.sunOutside });

  /** Works out the sky and the air of a view, and gives what shaders need to read them. */
  look({ uniforms }: View, ground: object) {
    const all = { ...ground, ...uniforms };
    fillTable(this.gl, this.sky, this.skyProgram, all);
    fillTable(this.gl, this.box, this.boxProgram, all);
    return { u_sky: this.sky.texture, u_air: this.box.texture };
  }

  private createProgram = (shader: string) => twgl.createProgramInfo(this.gl as unknown as WebGLRenderingContext, [square, shader]);

  delete() {
    for (const table of [this.clear, this.glow, this.skyLight, this.sky, this.box]) deleteTable(this.gl, table);
    for (const { program } of [this.skyProgram, this.boxProgram]) this.gl.deleteProgram(program);
  }
}
