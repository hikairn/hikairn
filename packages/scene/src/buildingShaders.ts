import { groundShader } from "./groundShaders.ts";
import { BUILDINGS_GRID } from "./source.ts";
import { projectShader } from "./view.ts";

/** Distance in metres up to which buildings stand. */
export const BUILDINGS_FAR = 4000;

/** What stands in a pixel, as the pictures of shapes say it: 1 for a tree, 0 for nothing, and this for a building. */
export const standingShader = `
const float BUILT = 0.5;
bool isBuilt(float standing) { return standing > 0.1 && standing < 0.9; }`;

export const buildingVertexShader = `#version 300 es
precision highp float;
precision highp int;
${groundShader}
${projectShader}
/** Place of the corner, then middle of the building. */
layout(location = 0) in vec4 a_place;
/** Height over the ground of the middle, in decimetres, or 0 for the foot of a wall. Then the side that a wall turns. */
layout(location = 1) in vec3 a_shape;
/** North west corner of the tile, and its width. */
uniform vec3 u_tile;
uniform vec3 u_eye;
out vec2 v_depth;
flat out vec2 v_side;

void main() {
  vec4 places = u_tile.xyxy + a_place / ${BUILDINGS_GRID.toFixed(1)} * u_tile.z;
  // Far buildings sink into the ground, so none appears at once.
  float shown = 1.0 - smoothstep(0.7, 1.0, length((places.zw - u_eye.xy) * metresAt(places.zw)) / ${BUILDINGS_FAR.toFixed(1)});
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (shown == 0.0) return;
  float ground = groundHeight(places.xy, 0);
  float middle = groundHeight(places.zw, 0);
  gl_Position = screenOf(places.xy, a_shape.x == 0.0 ? min(ground, middle) - 1.0 : middle + 0.1 * a_shape.x * shown);
  v_depth = gl_Position.zw;
  v_side = a_shape.yz / 32767.0;
}`;

export const buildingFragmentShader = `#version 300 es
precision highp float;
uniform float u_depthRange;
uniform vec3 u_wall;
in vec2 v_depth;
flat in vec2 v_side;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 shape;
${standingShader}

void main() {
  gl_FragDepth = (v_depth.x / v_depth.y * 0.5 + 0.5) * u_depthRange;
  colour = vec4(u_wall, 1.0);
  // A roof turns no side.
  shape = vec4(vec3(v_side, v_side == vec2(0.0) ? 1.0 : 0.0) * 0.5 + 0.5, BUILT);
}`;
