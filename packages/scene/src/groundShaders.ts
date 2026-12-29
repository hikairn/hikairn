import { TILE_SIZE } from "@rando/engine";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 8;
/** Tiles across the window of a level. */
export const SPAN = 4;
export const SIZE = SPAN * TILE_SIZE;
/** Corners of tiles inside a window, in each direction. */
export const INNER = SPAN - 1;
/** Side of the pictures of what is around a place, for each tile. */
export const AROUND_SIZE = 128;
/** Pictures of each level that say it: the light of the sky, then that of the ground in view, then the height under which mountains hide the sun, with whether all is known. */
export const AROUND = 3;

/** Latitude up to which the relief was measured, in degrees, then its place on a flat map, from 0 in the north. */
const MEASURED = 85;
const EDGE = 0.5 - Math.asinh(Math.tan((MEASURED * Math.PI) / 180)) / (2 * Math.PI);

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${placeShader}
const int LEVELS = ${LEVELS};
const int SIZE = ${SIZE};
const int SPAN = ${SPAN};
const int INNER = ${INNER};
uniform highp sampler2DArray u_heights;
uniform mediump sampler2DArray u_lights;
uniform mediump sampler2DArray u_waters;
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

int layerOf(int level) { return (u_finest + LEVELS - level) % LEVELS; }
vec2 pixelOf(vec2 place, int level) {
  float scale = u_pixels * exp2(-float(level));
  // From the last pixels that were measured to the pole, the ground goes on as it is.
  float edge = ${EDGE} + 1.5 / scale;
  place.y += max(edge - u_origin - place.y, 0.0) - max(u_origin + place.y - 1.0 + edge, 0.0);
  return place * scale + u_windows[level].xy;
}
/**
 * Place in the picture that holds a level, whose own pixels each cover some of the usual ones. It stays inside the piece of the place: reading
 * between two pixels would otherwise mix the edge with the next piece, which may hold nothing yet.
 */
vec3 onLevel(vec2 place, int level, float covered) {
  const float ACROSS = float(SIZE / SPAN);
  vec2 pixel = pixelOf(place, level) + u_windows[level].zw;
  vec2 corner = floor(pixel / ACROSS) * ACROSS;
  return vec3(clamp(pixel, corner + 0.5 * covered, corner + ACROSS - 0.5 * covered) / float(SIZE), layerOf(level));
}
bool within(vec2 pixel) { return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2))); }
float pixelHeight(ivec2 pixel, int level) {
  return texelFetch(u_heights, ivec3((pixel + ivec2(u_windows[level].zw)) & (SIZE - 1), layerOf(level)), 0).r;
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

/** The part after the comma blends a level with the next. */
float heightAt(vec2 place, float level) {
  float wanted = min(level, float(LEVELS - 1));
  int first = int(wanted);
  return mix(groundHeight(place, first), groundHeight(place, min(first + 1, LEVELS - 1)), fract(wanted));
}`;

export const waterTableShader = `
/** Share of the ground that water covers at a place. */
float waterIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    float found = textureLod(u_waters, onLevel(place, level, 1.0), 0.0).r;
    // Tables hold 0 where nothing is known, and all that they tell from half on.
    if (found > 0.45) return clamp(2.0 * found - 1.0, 0.0, 1.0);
  }
  return 0.0;
}`;

/** Reads the light and the slope of the ground, once they are worked out. */
export const workedOutShader = `
/** Share of the sun and of the sky, then slope of the ground. */
vec4 lightIn(vec2 place, int from) {
  for (int level = from; level < LEVELS && measuredAt(place); level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 light = textureLod(u_lights, onLevel(place, level, 1.0), 0.0);
    if (light.g > 0.015) return light;
  }
  return vec4(1.0, 1.0, 0.5, 0.5);
}

vec2 tiltOf(vec4 light) { return (light.ba * 255.0 - 128.0) / 127.0; }`;

export const sunShader = `
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same in the whole view, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }`;

/** Reads the light that comes from all around. */
export const aroundShader = `
uniform highp sampler2DArray u_around;
const float AROUND_COVERED = ${(TILE_SIZE / AROUND_SIZE).toFixed(1)};

/**
 * Light that comes to a place from all around: the sum of its directions, then how much there is. Light from a whole open sky is
 * (0, 0, 1, 2), and gives 1 to flat ground.
 */
struct Around {
  vec4 sky;
  vec4 ground;
};

/** From the finest level that knows it. */
Around aroundAt(vec2 place, int from) {
  for (int level = from; level < LEVELS && measuredAt(place); level++) {
    if (!within(pixelOf(place, level))) continue;
    vec3 at = onLevel(place, level, AROUND_COVERED);
    if (textureLod(u_around, at + vec3(0.0, 0.0, 2 * LEVELS), 0.0).g < 0.99) continue;
    return Around(textureLod(u_around, at, 0.0), textureLod(u_around, at + vec3(0.0, 0.0, LEVELS), 0.0));
  }
  return Around(vec4(0.0, 0.0, 1.0, 2.0), vec4(0.0));
}

/** Height under which mountains hide the sun. */
float ceilingAt(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec2 found = textureLod(u_around, onLevel(place, level, AROUND_COVERED) + vec3(0.0, 0.0, 2 * LEVELS), 0.0).rg;
    if (found.g > 0.99) return found.r;
  }
  return -10000.0;
}

/** What a side gets of it. This is exact for an even light, from everywhere or from half of the directions. */
float gotFrom(vec4 light, vec3 side) { return max(0.25 * light.w + 0.5 * dot(side, light.xyz), 0.0); }`;
