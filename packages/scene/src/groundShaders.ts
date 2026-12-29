import { TILE_SIZE } from "@rando/engine";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 8;
/** Tiles across the window of a level. */
export const SPAN = 4;
const SIZE = SPAN * TILE_SIZE;
/** Pieces held at once. */
export const PIECES = LEVELS * SPAN * SPAN;
/** Corners of tiles inside a window, in each direction. */
export const INNER = SPAN - 1;

/** Latitude up to which the relief was measured, in degrees, then its place on a flat map, from 0 in the north. */
const MEASURED = 85;
const EDGE = 0.5 - Math.asinh(Math.tan((MEASURED * Math.PI) / 180)) / (2 * Math.PI);

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${placeShader}
const int LEVELS = ${LEVELS};
const int PIECES = ${PIECES};
const int SIZE = ${SIZE};
const int SPAN = ${SPAN};
/** Pixels across a piece. */
const int ACROSS = ${TILE_SIZE};
const int INNER = ${INNER};
uniform highp sampler2DArray u_heights;
uniform vec4 u_windows[LEVELS];
/**
 * For each corner of the tiles inside each level, 1 when the relief is known on all its sides, 0 when it is not.
 * Four of them in a vec4 would take less room, but some graphics cards then need seconds to prepare the shaders.
 */
uniform float u_known[LEVELS * INNER * INNER];
uniform float u_pixels;
uniform int u_finest;
/** From 0 for a view of the Earth to 1 for a view of a place. */
uniform float u_local;

/** Whether the relief was measured at a place. Beyond, up to the poles, the ground is flat and open. */
bool measuredAt(vec2 place) { return abs(u_origin + place.y - 0.5) < 0.5 - ${EDGE}; }

vec2 pixelOf(vec2 place, int level) {
  float scale = u_pixels * exp2(-float(level));
  // From the last pixels that were measured to the pole, the ground goes on as it is.
  float edge = ${EDGE} + 1.5 / scale;
  place.y += max(edge - u_origin - place.y, 0.0) - max(u_origin + place.y - 1.0 + edge, 0.0);
  return place * scale + u_windows[level].xy;
}
/** Picture that holds the piece of a pixel. */
int pieceOf(ivec2 pixel, int level) {
  ivec2 slot = (pixel / ACROSS + ivec2(u_windows[level].zw)) % SPAN;
  return (((u_finest + LEVELS - level) % LEVELS) * SPAN + slot.y) * SPAN + slot.x;
}
/** Place in the pictures of the pieces. Reading between two pixels stops at the side of a piece, as the next one may hold nothing yet. */
vec3 onLevel(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level);
  return vec3(fract(pixel / float(ACROSS)), pieceOf(ivec2(pixel), level));
}
bool within(vec2 pixel) { return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2))); }
float pixelHeight(ivec2 pixel, int level) {
  return texelFetch(u_heights, ivec3(pixel % ACROSS, pieceOf(pixel, level)), 0).r;
}

/** Metres on the ground for a pixel. */
float pixelMetres(vec2 place, int level) { return metresAt(place) / u_pixels * exp2(float(level)); }

/** Seen from far away, slopes average out and mountains look flat. Real relief is rough at every scale, so it is raised to stay as rough. */
float raised(float pixel) { return max(1.0, pow(pixel / 80.0, 0.4)); }

float knownAt(ivec2 corner, int level) {
  corner -= 1;
  if (any(lessThan(corner, ivec2(0))) || any(greaterThanEqual(corner, ivec2(INNER)))) return 0.0;
  return u_known[(level * INNER + corner.y) * INNER + corner.x];
}

/** Share that a level takes in the height at a place: 1, down to 0 at the edge of what is known. */
float shareOf(vec2 pixel, int level) {
  if (!within(pixel)) return 0.0;
  vec2 tile = pixel / float(SIZE / SPAN);
  ivec2 corner = ivec2(tile);
  vec4 around = vec4(knownAt(corner, level), knownAt(corner + ivec2(1, 0), level), knownAt(corner + ivec2(0, 1), level), knownAt(corner + 1, level));
  vec2 part = tile - vec2(corner);
  vec2 rows = mix(around.xz, around.yw, part.x);
  // Full after a quarter of a tile.
  return min(4.0 * mix(rows.x, rows.y, part.y), 1.0);
}

/** Whether the ground is known at a place, from a level to the coarsest. Each level fades into the next, so the ground has no step. */
bool findHeight(vec2 place, int from, out float height) {
  height = 0.0;
  float left = 1.0;
  for (int level = max(from, 0); level < LEVELS && left > 0.001; level++) {
    vec2 pixel = pixelOf(place, level) - 0.5;
    float share = left * shareOf(pixel + 0.5, level);
    if (share == 0.0) continue;
    ivec2 corner = ivec2(floor(pixel));
    vec4 around = vec4(pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level), pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
    if (min(min(around.x, around.y), min(around.z, around.w)) < -9999.0) continue;
    vec2 part = fract(pixel);
    vec2 rows = mix(around.xz, around.yw, part.x);
    height += share * mix(rows.x, rows.y, part.y);
    left -= share;
  }
  if (left == 1.0) return false;
  height /= 1.0 - left;
  return true;
}

float groundHeight(vec2 place, int from) {
  float height;
  findHeight(place, from, height);
  return height;
}

/** Height from the finest level that holds a place, or 0. Levels do not blend, which is enough along a ray and much lighter. */
float quickHeight(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    vec2 pixel = pixelOf(place, level);
    if (!within(pixel)) continue;
    pixel -= 0.5;
    ivec2 corner = ivec2(floor(pixel));
    vec4 around = vec4(pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level), pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
    if (min(min(around.x, around.y), min(around.z, around.w)) < -9999.0) continue;
    vec2 part = fract(pixel);
    vec2 rows = mix(around.xz, around.yw, part.x);
    return mix(rows.x, rows.y, part.y);
  }
  return 0.0;
}

/** Side that the ground turns: east, south and up. */
vec3 normalAt(vec2 place, int level) {
  float pixel = pixelMetres(place, level);
  vec2 slope = vec2(0.0);
  // The ground is read in one place of the program, as each one makes it longer to prepare.
  for (int i = 0; i < 4; i++) {
    vec2 side = vec2(i == 0 ? 1.0 : i == 1 ? -1.0 : 0.0, i == 2 ? 1.0 : i == 3 ? -1.0 : 0.0);
    slope += side * groundHeight(place + side * pixel / metresAt(place), level);
  }
  return normalize(vec3(-slope * raised(pixel) / (2.0 * pixel), 1.0));
}

/** The part after the comma blends a level with the next. */
float heightAt(vec2 place, float level) {
  float wanted = min(level, float(LEVELS - 1));
  int first = int(wanted);
  return mix(quickHeight(place, first), quickHeight(place, min(first + 1, LEVELS - 1)), fract(wanted));
}`;

export const waterTableShader = `
uniform mediump sampler2DArray u_waters;
/** Share of the ground that water covers at a place. */
float waterIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    float found = textureLod(u_waters, onLevel(place, level), 0.0).r;
    // Tables hold 0 where nothing is known, and all that they tell from half on.
    if (found > 0.45) return clamp(2.0 * found - 1.0, 0.0, 1.0);
  }
  return 0.0;
}`;

/** Most light that is kept, 1 being that of the sun, or of an open sky, on ground that faces it. */
export const MOST = 1.6;

/** Reads what the ground receives, once it is worked out. */
export const receivedShader = `
uniform mediump sampler2DArray u_lights;

/** Shares of the sun and of the sky that the ground receives, with what slopes send to each other, then share that water covers. */
vec3 receivedFrom(vec2 place, int from, vec3 sun) {
  vec3 open = vec3(max(sun.z, 0.0), 1.0, 0.0);
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 light = textureLod(u_lights, onLevel(place, level), 0.0);
    if (light.a > 0.99) return measuredAt(place) ? vec3(light.rg * light.rg * ${MOST.toFixed(1)}, light.b) : vec3(open.rg, light.b);
  }
  return open;
}

/** The part after the comma blends a level with the next. */
vec3 receivedAt(vec2 place, float level, vec3 sun) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  return mix(receivedFrom(place, first, sun), receivedFrom(place, min(first + 1, LEVELS - 1), sun), fract(wanted));
}`;

export const sunShader = `
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same in the whole view, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }`;
