import { TILE_SIZE } from "@rando/engine";
import { CEILING_SIZE, sunShader, workedOutShader } from "./groundShaders.ts";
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
    if (ray - ground < 50.0) ground += treesOver(there, ground, level);
    reached = min(reached, 0.5 + raise * (ray - ground) / (away * 0.025 + pixel * 0.25));
    if (reached <= 0.0) break;
    away *= 1.14;
  }
  light = vec4(smoothstep(0.0, 1.0, reached));
}`;

/**
 * Looks towards the sun for the height that something needs to see it, then all around for the light of the sky and of the slopes in view.
 * That light is what fills the shade: a slope in the sun or a glacier in front of it makes it paler, a dark and closed valley does not.
 */
export const ceilingsShader = `${tileShader}
${sunShader}
${workedOutShader}
layout(location = 0) out vec4 ceiling;
layout(location = 1) out vec4 fromSky;
layout(location = 2) out vec4 fromGround;

uniform mediump sampler2DArray u_soils;

/** Share of the light that the ground of a place sends back, with its water and its woods. */
float sentBackBy(vec2 place, int from) {
  const float DARK = 0.05;
  vec2 cover = coverIn(place, from);
  float soil = 0.2;
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 found = textureLod(u_soils, onLevel(place, level), 0.0);
    if (!isKnown(found.a)) continue;
    soil = mix(dot(pow(found.rgb, vec3(2.2)), vec3(0.21, 0.72, 0.07)), 0.85, max(-growthOf(found.a), 0.0));
    break;
  }
  return mix(soil, DARK, max(cover.r, woodOf(cover.g)));
}

/** Side that the ground turns, and share of the light of the sun that it gets. */
vec4 sideAndLight(vec2 place, vec3 sun, int level) {
  vec4 light = lightIn(place, level);
  vec2 tilt = tiltOf(light);
  vec3 side = vec3(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.01)));
  return vec4(side, light.r * max(dot(side, sun), 0.0));
}

const int SIDES = 12;

/** Even light between two heights over the horizon, in radians, in one direction out of SIDES: the sum of its directions, then how much there is. */
vec4 between(vec2 direction, float low, float high) {
  float flatPart = 0.5 * (high - low) + 0.25 * (sin(2.0 * high) - sin(2.0 * low));
  float top = sin(high);
  float bottom = sin(low);
  return vec4(direction * flatPart, 0.5 * (top * top - bottom * bottom), top - bottom) * 2.0 / float(SIDES);
}

/** Looks around a place, from the ground at its feet up to the sky. */
void lookAround(vec2 place, vec3 sun) {
  /** Share of the light of the sky that ground gets on average. */
  const float OPEN = 0.8;
  float height = groundHeight(place, u_ownLevel);
  float metres = metresAt(place);
  float finest = pixelMetres(place, u_ownLevel);
  float raise = raised(finest);
  vec4 own = sideAndLight(place, sun, u_ownLevel + 2);
  float feet = sentBackBy(place, u_ownLevel);
  fromSky = vec4(0.0);
  fromGround = vec4(0.0);
  float paleness = 0.0;
  for (int side = 0; side < SIDES; side++) {
    float angle = (float(side) + 0.5) * 6.2831853 / float(SIDES);
    vec2 direction = vec2(cos(angle), sin(angle));
    // The ground at its feet, then each slope in front above those before it.
    float seen = atan(-dot(own.xy, direction), own.z);
    vec4 light = feet * between(direction, -1.5707963, seen);
    fromGround += own.w * light;
    fromSky += OPEN * light;
    paleness += feet / float(SIDES);
    float away = finest * 4.0;
    for (int i = 0; i < 10; i++) {
      int level = u_ownLevel + int(max(0.0, log2(away / finest * 0.25)));
      vec2 there = place + direction / metres * away;
      float top = groundHeight(there, level);
      float rise = atan((top - height) * raise, away);
      away *= 1.8;
      if (rise <= seen) continue;
      light = sentBackBy(there, level) * between(direction, seen, rise);
      fromGround += sideAndLight(there, sun, level).w * light;
      fromSky += OPEN * light;
      seen = rise;
    }
    // A clear sky is brighter on the side of the sun.
    fromSky += (1.0 + 0.5 * dot(direction, sun.xy)) * between(direction, seen, 1.5707963);
  }
  // Light goes from slope to slope until it finds the sky, longer in a closed valley and over snow.
  float closed = clamp(1.0 - 0.5 * fromSky.w, 0.0, 1.0);
  fromGround /= 1.0 - paleness * closed;
}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float pixel = pixelMetres(place, u_ownLevel) * float(${TILE_SIZE / CEILING_SIZE});
  vec3 sun = sunAt(place);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metresAt(place);
  float rise = sun.z / flatPart;
  float own = groundHeight(place, u_ownLevel);
  float highest = own;
  float away = pixel;
  for (int i = 0; i < 40; i++) {
    int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.5)));
    vec2 there = place + direction * away;
    highest = max(highest, groundHeight(there, level) - away * rise);
    away *= 1.2;
  }
  ceiling = vec4(highest, 1.0, highest - own, 1.0);
  lookAround(place, sun);
}`;

/** Looks around each point of the ground for how much of the sky the slopes leave visible, and keeps its own slope. */
export const opennessShader = `${tileShader}
out vec4 light;

const int SIDES = 8;

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float height = groundHeight(place, u_ownLevel);
  float metres = metresAt(place);
  float pixel = pixelMetres(place, u_ownLevel);
  float raise = raised(pixel);
  float open = 0.0;
  for (int side = 0; side < SIDES; side++) {
    float angle = (float(side) + 0.5) * 6.2831853 / float(SIDES);
    vec2 direction = vec2(cos(angle), sin(angle)) / metres;
    float steepest = 0.0;
    float away = pixel * 1.5;
    for (int i = 0; i < 9; i++) {
      int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.25)));
      steepest = max(steepest, (groundHeight(place + direction * away, level) - height) * raise / away);
      away *= 1.9;
    }
    open += 1.0 / (1.0 + steepest * steepest);
  }
  vec2 side = vec2(pixel / metres, 0.0);
  vec2 slope = vec2(
    groundHeight(place + side.xy, u_ownLevel) - groundHeight(place - side.xy, u_ownLevel),
    groundHeight(place + side.yx, u_ownLevel) - groundHeight(place - side.yx, u_ownLevel)) * raise / (2.0 * pixel);
  vec2 tilt = -slope / sqrt(1.0 + dot(slope, slope));
  // An open sky of zero means not known yet. The middle of the bytes is flat ground.
  light = vec4(0.0, max(open / float(SIDES), 0.02), (tilt * 127.0 + 128.0) / 255.0);
}`;
