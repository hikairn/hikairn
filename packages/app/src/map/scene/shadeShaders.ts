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

/** Looks towards the sun for the height that something needs to see it. */
export const ceilingsShader = `${tileShader}
${sunShader}
out vec4 ceiling;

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
  ceiling = vec4(highest, 1.0, 0.0, 1.0);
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
  // Under the trees, little of the sky is left.
  float under = coverIn(place, u_ownLevel).g * (1.0 - min(treesOver(place, height, u_ownLevel) / CANOPY, 1.0));
  open *= 1.0 - 0.6 * under;
  vec2 side = vec2(pixel / metres, 0.0);
  vec2 slope = vec2(
    groundHeight(place + side.xy, u_ownLevel) - groundHeight(place - side.xy, u_ownLevel),
    groundHeight(place + side.yx, u_ownLevel) - groundHeight(place - side.yx, u_ownLevel)) * raise / (2.0 * pixel);
  vec2 tilt = -slope / sqrt(1.0 + dot(slope, slope));
  // An open sky of zero means not known yet. The middle of the bytes is flat ground.
  light = vec4(0.0, max(open / 12.0, 0.02), (tilt * 127.0 + 128.0) / 255.0);
}`;
