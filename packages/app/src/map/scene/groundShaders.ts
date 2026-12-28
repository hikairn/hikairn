import { TILE_SIZE } from "@rando/engine";
import { HEIGHT_STEPS } from "../../data/cover.ts";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 6;
/** Tiles across the window of a level. */
export const SPAN = 4;
export const SIZE = SPAN * TILE_SIZE;
/** Side of the pictures of the heights under which mountains hide the sun, for each tile. */
export const CEILING_SIZE = 128;

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${placeShader}
const int LEVELS = ${LEVELS};
const int SIZE = ${SIZE};
uniform highp sampler2DArray u_heights;
uniform mediump sampler2DArray u_lights;
uniform mediump sampler2DArray u_covers;
uniform vec4 u_windows[LEVELS];
uniform float u_pixels;
uniform int u_finest;
/** From 0 for a view of the Earth to 1 for a view of a place. */
uniform float u_local;

int layerOf(int level) { return (u_finest + LEVELS - level) % LEVELS; }
vec2 pixelOf(vec2 place, int level) { return place * u_pixels * exp2(-float(level)) + u_windows[level].xy; }
/** Place in the picture that holds a level. */
vec3 onLevel(vec2 place, int level) { return vec3((pixelOf(place, level) + u_windows[level].zw) / float(SIZE), layerOf(level)); }
bool within(vec2 pixel) { return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2))); }
float pixelHeight(ivec2 pixel, int level) {
  return texelFetch(u_heights, ivec3((pixel + ivec2(u_windows[level].zw)) & (SIZE - 1), layerOf(level)), 0).r;
}

/** Metres on the ground for a pixel. */
float pixelMetres(vec2 place, int level) { return metresAt(place) / u_pixels * exp2(float(level)); }

/** Seen from far away, slopes average out and mountains look flat. Real relief is rough at every scale, so it is raised to stay as rough. */
float raised(float pixel) { return max(1.0, pow(pixel / 80.0, 0.4)); }

/** Whether the ground is known at a place, from a level to the coarsest. */
bool findHeight(vec2 place, int from, out float height) {
  for (int level = max(from, 0); level < LEVELS; level++) {
    vec2 pixel = pixelOf(place, level) - 0.5;
    if (!within(pixel)) continue;
    ivec2 corner = ivec2(floor(pixel));
    vec4 around = vec4(pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level), pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
    if (min(min(around.x, around.y), min(around.z, around.w)) < -9999.0) continue;
    vec2 part = fract(pixel);
    vec2 rows = mix(around.xz, around.yw, part.x);
    height = mix(rows.x, rows.y, part.y);
    return true;
  }
  height = 0.0;
  return false;
}

float groundHeight(vec2 place, int from) {
  float height;
  findHeight(place, from, height);
  return height;
}`;

/** Water, height of the trees in metres and glaciers at a place. */
export const coverShader = `
/** Share of the ground that trees of some height hide. */
float woodOf(float tall) { return smoothstep(1.0, 4.0, tall); }

vec3 coverIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 cover = textureLod(u_covers, onLevel(place, level), 0.0);
    if (cover.a > 0.99) return cover.rgb * vec3(1.0, ${(255 / HEIGHT_STEPS).toFixed(2)}, 1.0);
  }
  return vec3(0.0);
}`;

export const sunShader = `
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same everywhere, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }`;

/** Reads under which height mountains hide the sun, and the light that they send back. */
export const ceilingShader = `
uniform highp sampler2DArray u_ceilings;

vec4 fromAround(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 around = textureLod(u_ceilings, onLevel(place, level), 0.0);
    if (around.g > 0.99) return around;
  }
  return vec4(-10000.0, 1.0, 0.0, 0.0);
}

float ceilingAt(vec2 place, int from) { return fromAround(place, from).r; }
/** Shares of the sun and of the sky. */
vec2 sentBackAt(vec2 place, int from) { return fromAround(place, from).ba; }`;

