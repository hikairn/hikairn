import { groundShader } from "./groundShaders.ts";
import { BUILDINGS_GRID } from "./source.ts";
import { projectShader } from "./view.ts";

/** Distance in metres up to which buildings stand. */
export const BUILDINGS_FAR = 4000;

/** What stands in a pixel, as the pictures of shapes say it: 1 for a tree, 0 for nothing, and these in between. */
export const standingShader = `
const float WALL = ${(1 / 3).toFixed(4)};
const float ROOF = ${(2 / 3).toFixed(4)};
bool isBuilt(float standing) { return standing > 0.1 && standing < 0.9; }
bool isWall(float standing) { return standing > 0.1 && standing < 0.5; }`;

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
/** Where the ground under the corner is on the screen. */
out vec4 v_foot;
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
  v_foot = screenOf(places.xy, ground);
  v_depth = gl_Position.zw;
  v_side = a_shape.yz / 32767.0;
}`;

export const buildingFragmentShader = `#version 300 es
precision highp float;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform vec3 u_wall;
in vec4 v_foot;
in vec2 v_depth;
flat in vec2 v_side;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 shape;
${standingShader}

void main() {
  gl_FragDepth = (v_depth.x / v_depth.y * 0.5 + 0.5) * u_depthRange;
  colour = vec4(u_wall, 1.0);
  shape = vec4(vec3(v_side, 0.0) * 0.5 + 0.5, WALL);
  if (v_side != vec2(0.0)) return;
  // The map shows the roof from above, laid on the ground. When a ridge hides that ground, it says nothing of the roof.
  shape = vec4(0.5, 0.5, 1.0, ROOF);
  vec3 foot = v_foot.xyz / v_foot.w * 0.5 + 0.5;
  float ahead = (1.0 - textureLod(u_depths, foot.xy, 0.0).r / u_depthRange) / (1.0 - foot.z);
  bool seen = all(greaterThan(foot.xy, vec2(0.0))) && all(lessThan(foot.xy, vec2(1.0))) && abs(ahead - 1.0) < 0.05;
  if (seen) colour.rgb = textureLod(u_colours, foot.xy, 0.0).rgb;
}`;
