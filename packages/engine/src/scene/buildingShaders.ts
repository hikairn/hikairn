import { skyAndAirShader } from "./airShaders.ts";
import { groundShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { BUILDINGS_GRID } from "./source.ts";
import { toneShader } from "./tone.ts";
import { projectShader } from "./view.ts";

/** Distance in metres up to which buildings stand. */
export const BUILDINGS_FAR = 4000;

export const buildingVertexShader = `#version 300 es
precision highp float;
precision highp int;
${groundShader}
${lightShader}
${projectShader}
${skyAndAirShader}
/** Place of the corner, then middle of the building. */
layout(location = 0) in vec4 a_place;
/** Height over the ground of the middle, in decimetres, or 0 for the foot of a wall. Then the side that a wall turns. */
layout(location = 1) in vec3 a_shape;
/** North west corner of the tile, and its width. */
uniform vec3 u_tile;
flat out vec3 v_light;
out vec3 v_added;
out vec3 v_clear;
/** Height over the foot of the wall, in metres. */
out float v_rise;

/** What a wall or a roof receives. It stands on the ground of a town, which is close to flat, so what that ground gets tells what reaches it. */
vec2 receivedByWall(vec2 ground, vec3 normal, vec3 sun) {
  float reached = min(ground.x / max(sun.z, 0.1), 1.0);
  return vec2(reached * max(dot(normal, sun), 0.0) + 0.1 * ground.x * (1.0 - normal.z), ground.y * (0.5 + 0.5 * normal.z));
}

void main() {
  vec4 places = u_tile.xyxy + a_place / ${BUILDINGS_GRID.toFixed(1)} * u_tile.z;
  // Far buildings sink into the ground, so none appears at once.
  float shown = 1.0 - smoothstep(0.7, 1.0, length((pointAt(places.zw, 0.0) - u_eye).xy) / ${BUILDINGS_FAR.toFixed(1)});
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (shown == 0.0) return;
  float ground = groundHeight(places.xy, 0);
  float middle = groundHeight(places.zw, 0);
  v_rise = 0.1 * a_shape.x * shown;
  float height = a_shape.x == 0.0 ? min(ground, middle) - 1.0 : middle + v_rise;
  vec3 point = pointAt(places.xy, height);
  gl_Position = screenOf(point);
  // A roof turns no side.
  vec2 side = a_shape.yz / 32767.0;
  vec3 normal = normalize(vec3(side, side == vec2(0.0) ? 1.0 : 0.0));
  vec3 sun = sunAt(places.zw);
  v_light = lightOf(receivedByWall(receivedFrom(places.zw, sun).xy, normal, sun), middle, sun);
  Air air = airBefore(point);
  v_added = air.light;
  v_clear = air.clear;
}`;

export const buildingFragmentShader = `#version 300 es
precision highp float;
uniform vec3 u_wall;
flat in vec3 v_light;
in vec3 v_added;
in vec3 v_clear;
in float v_rise;
out vec4 colour;
${toneShader}

void main() {
  // Less of the sky gets to the foot of a wall.
  float open = mix(0.65, 1.0, smoothstep(0.0, 5.0, v_rise));
  colour = vec4(coloursOf(pow(u_wall, vec3(2.2)) * v_light * open * v_clear + v_added), 1.0);
}`;
