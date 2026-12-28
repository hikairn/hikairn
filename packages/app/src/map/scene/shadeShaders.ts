import { TILE_SIZE } from "@rando/engine";
import { CEILING_SIZE, sunShader } from "./groundShaders.ts";
import { treeShader } from "./treeShaders.ts";

/** Each of these fills one tile, once, with what its light needs to know. */
const tileShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_ownLevel;
${treeShader}`;

/** Follows a ray from each point of the ground, or from the top of its trees, to the sun. */
export const shadowShader = `${tileShader}
${sunShader}
out vec4 light;

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_ownLevel);
  height += treesOver(place, height, u_ownLevel);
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
    vec2 there = place + direction * away;
    float ground = groundHeight(there, level);
    // Higher than any tree, there is only relief.
    if (ray - ground < 30.0) ground += treesOver(there, ground, level);
    reached = min(reached, 0.5 + raise * (ray - ground) / (away * 0.025 + pixel * 0.25));
    if (reached <= 0.0) break;
    away *= 1.14;
  }
  light = vec4(smoothstep(0.0, 1.0, reached), 0.0, 0.0, 1.0);
}`;

/**
 * Looks towards the sun for the height that something needs to see it, then around for the light that slopes send back to each other.
 * That light is what fills the shade: a slope in the sun or a glacier in front of it makes it paler, a dark and closed valley does not.
 */
export const ceilingsShader = `${tileShader}
${sunShader}
out vec4 ceiling;

/** Share of the light that rock and grass, water, woods and glaciers send back. */
float sentBackBy(vec3 cover) { return mix(mix(0.2, 0.05, max(cover.r, cover.g)), 0.55, cover.b); }

/** Share of the sun that slopes leave to a place. */
float reached(vec2 place, float height, vec2 direction, float rise, float pixel, int level) {
  float left = 1.0;
  float away = pixel * 2.0;
  for (int i = 0; i < 7; i++) {
    left = min(left, 0.5 + (height + away * rise - groundHeight(place + direction * away, level)) / (away * 0.1 + pixel * 0.5));
    away *= 1.9;
  }
  return clamp(left, 0.0, 1.0);
}

/** Side that the ground turns, a pixel of a level being its finest detail. */
vec3 sideAt(vec2 place, float height, float raise, int level) {
  float pixel = pixelMetres(place, level);
  float step = pixel / metresAt(place);
  vec2 slope = vec2(groundHeight(place + vec2(step, 0.0), level), groundHeight(place + vec2(0.0, step), level)) - height;
  return normalize(vec3(-slope * raise, pixel));
}

/**
 * Light that ground turned to a side gets from everything under some height over the horizon, in radians, along one direction. The first
 * number is how much it faces that direction, the second how much it faces the sky.
 */
float gathered(vec2 faced, float rise) {
  return faced.x * (0.5 * rise + 0.25 * sin(2.0 * rise)) + faced.y * 0.5 * sin(rise) * sin(rise);
}

/** Share of the sun, then of the sky, that comes back from the ground in view: the slopes in front, and what is below. */
vec2 sentBack(vec2 place, vec3 sun) {
  const int SIDES = 8;
  float height = groundHeight(place, u_ownLevel);
  float metres = metresAt(place);
  float finest = pixelMetres(place, u_ownLevel);
  float raise = raised(finest);
  vec3 own = sideAt(place, height, raise, u_ownLevel + 2);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 back = vec2(0.0);
  for (int side = 0; side < SIDES; side++) {
    float angle = (float(side) + 0.5) * 6.2831853 / float(SIDES);
    vec2 direction = vec2(cos(angle), sin(angle));
    vec2 faced = vec2(dot(own.xy, direction), own.z);
    // From its own slope up, each place shows what is above those in front of it.
    float seen = atan(-faced.x, faced.y);
    float away = finest * 4.0;
    for (int i = 0; i < 10; i++) {
      int level = u_ownLevel + int(max(0.0, log2(away / finest * 0.25)));
      vec2 there = place + direction / metres * away;
      float top = groundHeight(there, level);
      float rise = atan((top - height) * raise, away);
      away *= 1.8;
      if (rise <= seen) continue;
      float lit = max(dot(sideAt(there, top, raise, level), sun), 0.0);
      if (lit > 0.0) lit *= reached(there, top, sun.xy / flatPart / metres, sun.z / flatPart / raise, pixelMetres(there, level), level);
      back += (gathered(faced, rise) - gathered(faced, seen)) * sentBackBy(coverIn(there, level)) * vec2(lit, 0.8);
      seen = rise;
    }
  }
  return 2.0 * back / float(SIDES);
}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float pixel = pixelMetres(place, u_ownLevel) * float(${TILE_SIZE / CEILING_SIZE});
  vec3 sun = sunAt(place);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metresAt(place);
  float rise = sun.z / flatPart;
  float highest = groundHeight(place, u_ownLevel);
  float away = pixel;
  for (int i = 0; i < 40; i++) {
    int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.5)));
    vec2 there = place + direction * away;
    highest = max(highest, groundHeight(there, level) + CANOPY * coverIn(there, level).g - away * rise);
    away *= 1.2;
  }
  ceiling = vec4(highest, 1.0, sentBack(place, sun));
}`;

/** Looks around each point of the ground for how much of the sky the slopes leave visible, and keeps its own slope. */
export const opennessShader = `${tileShader}
out vec4 light;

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
