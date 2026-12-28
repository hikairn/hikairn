import { TILE_SIZE } from "@rando/engine";
import { HEIGHT_STEPS } from "./source.ts";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 8;
/** Tiles across the window of a level. */
export const SPAN = 4;
export const SIZE = SPAN * TILE_SIZE;
/** Corners of tiles inside a window, in each direction. */
export const INNER = SPAN - 1;
/** Side of the pictures of the heights under which mountains hide the sun, for each tile. */
export const CEILING_SIZE = 128;
/**
 * Pictures of each level that say what is around a place: these heights, then the light of the sky, then that of the ground in view.
 * The last one is the light that a photo holds, as a line: how much its logarithm follows that of the photo, then where it starts.
 */
export const AROUND = 4;

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${placeShader}
const int LEVELS = ${LEVELS};
const int SIZE = ${SIZE};
const int SPAN = ${SPAN};
const int INNER = ${INNER};
uniform highp sampler2DArray u_heights;
uniform mediump sampler2DArray u_lights;
uniform mediump sampler2DArray u_covers;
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

int layerOf(int level) { return (u_finest + LEVELS - level) % LEVELS; }
vec2 pixelOf(vec2 place, int level) {
  float scale = u_pixels * exp2(-float(level));
  // Maps stop before the poles, and their last row goes on up to there.
  float south = u_origin + place.y;
  place.y += max(1.0 / scale - south, 0.0) - max(south - 1.0 + 1.0 / scale, 0.0);
  return place * scale + u_windows[level].xy;
}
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
}`;

/** Water, height of the trees in metres and glaciers at a place. */
export const coverShader = `
/** Share of the ground that trees of some height hide. */
float woodOf(float tall) { return smoothstep(1.0, 4.0, tall); }

/** Whether the cover is known at a place, from a level to the one before another. */
bool findCover(vec2 place, int from, int to, out vec3 cover) {
  for (int level = from; level < to; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 found = textureLod(u_covers, onLevel(place, level), 0.0);
    if (found.a < 0.99) continue;
    cover = found.rgb * vec3(1.0, ${(255 / HEIGHT_STEPS).toFixed(2)}, 1.0);
    return true;
  }
  cover = vec3(0.0);
  return false;
}

vec3 coverIn(vec2 place, int from) {
  vec3 cover;
  findCover(place, from, LEVELS, cover);
  return cover;
}`;

/** Reads the light and the slope of the ground, once they are worked out. */
export const workedOutShader = `
/** Share of the sun and of the sky, then slope of the ground. */
vec4 lightIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 light = textureLod(u_lights, onLevel(place, level), 0.0);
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

/** Reads under which height mountains hide the sun, and the light that comes from all around. */
export const ceilingShader = `
uniform highp sampler2DArray u_ceilings;
/** Added to the light of a photo before its logarithm. */
const float DARKEST_SEEN = 0.01;

/** Finest level that knows what is around a place, or none. */
int levelAround(vec2 place, int from, out float ceiling) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec2 found = textureLod(u_ceilings, onLevel(place, level), 0.0).rg;
    if (found.g < 0.99) continue;
    ceiling = found.r;
    return level;
  }
  ceiling = -10000.0;
  return -1;
}

float ceilingAt(vec2 place, int from) {
  float ceiling;
  levelAround(place, from, ceiling);
  return ceiling;
}

/**
 * Share of the sun that gets to the top of a wood, which only mountains can hide. It counts from the ground that they were compared with, as
 * the ground on the screen is finer. The edge of a shadow is as soft as what a pixel of the relief can tell.
 */
float sunOver(vec2 place, float tall, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 found = textureLod(u_ceilings, onLevel(place, level), 0.0);
    if (found.g < 0.99) continue;
    float soft = max(4.0, 0.5 * pixelMetres(place, level));
    return 1.0 - smoothstep(0.0, 2.0 * soft, found.b - tall);
  }
  return 1.0;
}

/**
 * Light that comes to a place from all around: the sum of its directions, then how much there is. Light from a whole open sky is
 * (0, 0, 1, 2), and gives 1 to flat ground.
 */
struct Around {
  vec4 sky;
  vec4 ground;
};

Around aroundAt(vec2 place, int from) {
  float ceiling;
  int level = levelAround(place, from, ceiling);
  if (level < 0) return Around(vec4(0.0, 0.0, 1.0, 2.0), vec4(0.0));
  vec3 at = onLevel(place, level);
  return Around(textureLod(u_ceilings, at + vec3(0.0, 0.0, LEVELS), 0.0), textureLod(u_ceilings, at + vec3(0.0, 0.0, 2 * LEVELS), 0.0));
}

/** Light that the photo already holds at a place, where it sends some light to the eye. Open flat ground has 1. */
float heldAt(vec2 place, int from, float sent) {
  // Each level hides the coarser ones where it is there.
  vec2 line = vec2(0.0);
  float left = 1.0;
  for (int level = from; level < LEVELS && left > 0.01; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 found = textureLod(u_ceilings, onLevel(place, level) + vec3(0.0, 0.0, 3 * LEVELS), 0.0);
    line += left * found.rg;
    left *= 1.0 - found.a;
  }
  return clamp(exp(line.x * log(sent + DARKEST_SEEN) + line.y), 0.1, 2.0);
}

/** What a side gets of it. This is exact for an even light, from everywhere or from half of the directions. */
float gotFrom(vec4 light, vec3 side) { return max(0.25 * light.w + 0.5 * dot(side, light.xyz), 0.0); }`;
