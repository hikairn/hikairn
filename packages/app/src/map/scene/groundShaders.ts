import { TILE_SIZE } from "@rando/engine";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 6;
/** Tiles across the window of a level. */
export const SPAN = 4;
export const SIZE = SPAN * TILE_SIZE;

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

int layerOf(int level) { return (u_finest + LEVELS - level) % LEVELS; }
vec2 pixelOf(vec2 place, int level) { return place * u_pixels * exp2(-float(level)) + u_windows[level].xy; }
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

export const sunShader = `
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same everywhere, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }`;

/** Follows a ray from each point of the ground to the sun. */
export const shadowShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_ownLevel;
out vec4 light;
${groundShader}
${sunShader}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_ownLevel);
  float metres = metresAt(place);
  float pixel = pixelMetres(place, u_ownLevel);
  float raise = raised(pixel);
  vec3 sun = sunAt(place);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metres;
  float rise = sun.z / flatPart / raise;
  float reached = 1.0;
  float away = pixel * 1.5;
  for (int i = 0; i < 64; i++) {
    float ray = height + pixel * 0.15 + away * rise;
    if (ray > 9000.0) break;
    // The sun is not a point, so shadows get softer with distance, and coarser heights are enough.
    int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.1)));
    reached = min(reached, 0.5 + raise * (ray - groundHeight(place + direction * away, level)) / (away * 0.025 + pixel * 0.25));
    if (reached <= 0.0) break;
    away *= 1.14;
  }
  light = vec4(smoothstep(0.0, 1.0, reached), 0.0, 0.0, 1.0);
}`;

/** Looks around each point of the ground for how much of the sky the slopes leave visible, and keeps its own slope. */
export const skyShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_ownLevel;
out vec4 light;
${groundShader}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_ownLevel);
  float metres = metresAt(place);
  float pixel = pixelMetres(place, u_ownLevel);
  float raise = raised(pixel);
  float open = 0.0;
  for (int side = 0; side < 12; side++) {
    float angle = (float(side) + 0.5) * 0.5235988;
    vec2 direction = vec2(cos(angle), sin(angle)) / metres;
    float steepest = 0.0;
    float away = pixel * 1.5;
    for (int i = 0; i < 12; i++) {
      int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.25)));
      steepest = max(steepest, (groundHeight(place + direction * away, level) - height) * raise / away);
      away *= 1.6;
    }
    open += 1.0 / (1.0 + steepest * steepest);
  }
  vec2 side = vec2(pixel / metres, 0.0);
  vec2 slope = vec2(
    groundHeight(place + side.xy, u_ownLevel) - groundHeight(place - side.xy, u_ownLevel),
    groundHeight(place + side.yx, u_ownLevel) - groundHeight(place - side.yx, u_ownLevel)) * raise / (2.0 * pixel);
  vec2 tilt = -slope / sqrt(1.0 + dot(slope, slope));
  // An open sky of zero means not known yet. The middle of the bytes is flat ground.
  light = vec4(0.0, max(open / 12.0, 0.02), (tilt * 127.0 + 128.0) / 255.0);
}`;
