import { airShader, skyAndAirShader } from "./airShaders.ts";
import { cloudShader } from "./clouds.ts";
import { contourShader } from "./contourShader.ts";
import { coverShader } from "./Cover.ts";
import { pieceShader, receivedInShader, sunShader } from "./groundShaders.ts";
import { pixelNoiseShader } from "./random.ts";
import { BORDER, SQUARES } from "./Surface.ts";
import { toneShader } from "./tone.ts";
import { placeShader, projectShader } from "./view.ts";

/** Corners across the mesh of a tile: those of its squares, and one more on each side for what hangs from it. */
export const CORNERS = SQUARES + 3;

const start = `#version 300 es
precision highp float;
precision highp int;
${placeShader}
${sunShader}
${projectShader}
${airShader}
${skyAndAirShader}`;

/** Places the ground, and works out all that changes slowly from a place to the next: the light of the hour, the air, what water mirrors. */
export const groundVertexShader = `${start}
/** North west corner of the tile, and its width. */
uniform vec3 u_tile;
uniform sampler2D u_ground;
/** How far the sides of the tile hang, in metres, to hide any gap with the next one. */
uniform float u_hanging;
/** Whether to draw, instead of the tile, what goes on from it to a pole: 1 for the south, -1 for the north, 0 for neither. */
uniform float u_pole;

/** Place in the tile, then from the origin. */
out vec4 v_place;
/** Way from the eye as felt there, in metres, then height. */
out vec4 v_way;
/** Light of the sun on ground that faces it, then share of it that flat ground gets. */
out vec4 v_sun;
out vec3 v_sky;
out vec3 v_added;
out vec3 v_clear;
/** The sky that water mirrors, and how much of it. */
out vec4 v_mirrored;

void main() {
  ivec2 corner = ivec2(gl_VertexID % ${CORNERS}, gl_VertexID / ${CORNERS}) - 1;
  ivec2 inside = clamp(corner, 0, ${SQUARES});
  vec2 part = vec2(inside) / ${SQUARES.toFixed(1)};
  vec2 place = u_tile.xy + part * u_tile.z;
  if (u_pole != 0.0) {
    // Three tiles further, the pole is close. The last row is on it, as good as.
    float beyond = corner.y > ${SQUARES} ? 9.0 : 3.0 * part.y;
    part.y = max(u_pole, 0.0);
    inside.y = int(part.y) * ${SQUARES};
    place.y = u_tile.y + (part.y + u_pole * beyond) * u_tile.z;
  }
  vec4 written = texelFetch(u_ground, inside + ${BORDER}, 0) * 255.0;
  float height = written.r * 256.0 + written.g + written.b / 256.0 - 32768.0;
  vec3 point = pointAt(place, height);
  gl_Position = screenOf(corner == inside || u_pole != 0.0 ? point : pointAt(place, height - u_hanging));

  vec3 sun = sunAt(place);
  vec3 way = wayTo(point, place);
  vec3 ray = normalize(way);
  Air air = airBefore(point);
  v_place = vec4(part, place);
  v_way = vec4(way, height);
  v_sun = vec4(sunLight(height, sun), max(sun.z, 0.0));
  v_sky = skyLight(height, sun);
  v_added = air.light;
  v_clear = air.clear;
  // Lakes and seas are still: they keep the colour of the map, and mirror the sky as much as they are seen from the side.
  v_mirrored = vec4(skySeen(vec3(ray.xy, max(-ray.z, 0.01)), sun, false), 0.02 + 0.98 * pow(1.0 - clamp(-ray.z, 0.0, 1.0), 5.0));
}`;

/** Places a quarter of a tile on the flat map. The camera is above its centre, and there is no air in between. */
export const flatVertexShader = `#version 300 es
precision highp float;
precision highp int;
${placeShader}
${sunShader}
${airShader}
${pieceShader}
uniform mat4 u_toScreen;
uniform vec3 u_tile;
uniform vec2 u_quarter;
uniform vec4 u_piece;
uniform float u_metres;
uniform float u_reach;
out vec4 v_place;
out vec4 v_way;
out vec4 v_sun;
out vec3 v_sky;
out vec3 v_added;
out vec3 v_clear;
out vec4 v_mirrored;

void main() {
  vec2 part = 0.5 * (u_quarter + vec2(gl_VertexID % 2, gl_VertexID / 2));
  vec2 place = u_tile.xy + part * u_tile.z;
  float height = u_piece.w < 0.0 ? 0.0 : heightIn((u_piece.xy + part * u_piece.z) * float(ACROSS), int(u_piece.w));
  vec3 sun = sunAt(place);
  gl_Position = u_toScreen * vec4(place, 0.0, 1.0);
  v_place = vec4(part, place);
  v_way = vec4(place * u_metres, -u_reach * u_metres, height);
  v_sun = vec4(sunLight(height, sun), max(sun.z, 0.0));
  v_sky = skyLight(height, sun);
  v_added = vec3(0.0);
  v_clear = vec3(1.0);
  v_mirrored = vec4(0.0);
}`;

/** Gives the ground its colour: what the map paints, in the light that this place receives, seen through the air. The flat map is already painted on the screen, and the other one on each tile. */
export const groundFragmentShader = (flat: boolean) => `#version 300 es
precision highp float;
precision highp int;
in vec4 v_place;
in vec4 v_way;
in vec4 v_sun;
in vec3 v_sky;
in vec3 v_added;
in vec3 v_clear;
in vec4 v_mirrored;
/** What the map paints. */
uniform sampler2D u_painted;
/** The tile in the piece of ground that lights it: its corner, its width, then the picture of the piece, or -1 when there is none. */
uniform vec4 u_piece;
uniform float u_origin;
uniform float u_metres;
uniform float u_reach;
out vec4 colour;
${pieceShader}
${receivedInShader}
${contourShader}
${coverShader}
${toneShader}
${pixelNoiseShader}

/** Light that a colour sends back, for each part of what it gets. */
vec3 reflectedBy(vec3 colour) { return pow(colour, vec3(2.2)); }

void main() {
  float distance = length(v_way.xyz);
  vec2 inside = u_piece.xy + v_place.xy * u_piece.z;
  bool lit = u_piece.w >= 0.0;
  // The first and the last pixels of a light are on the sides of its piece.
  vec4 light = texture(u_lights, vec3((inside * float(ACROSS - 1) + 0.5) / float(ACROSS), max(u_piece.w, 0.0)));
  // Beyond the map, there is sea in the north and ice in the south.
  vec3 received = lit ? receivedIn(light) : vec3(v_sun.a, 1.0, u_origin + v_place.w < 0.0 ? 1.0 : 0.0);
  vec3 painted = ${flat ? "texelFetch(u_painted, ivec2(gl_FragCoord.xy), 0)" : "texture(u_painted, vec2(v_place.x, 1.0 - v_place.y))"}.rgb;
  vec3 own = reflectedBy(covered(painted, v_place.zw, distance));
  if (lit && u_contours.x > 0.0) own = mix(own, reflectedBy(u_contour), contourAt(heightIn(inside * float(ACROSS), int(u_piece.w)), v_way.xyz, distance) * (1.0 - received.z));
  vec3 seen = mix(own * (v_sun.rgb * received.x + v_sky * received.y), v_mirrored.rgb, v_mirrored.a * received.z);
  colour = vec4(coloursOf(seen * v_clear + v_added) + (pixelNoise() - 0.5) / 255.0, 1.0);
}`;

/** Covers the whole screen, behind everything. */
export const skyVertexShader = `#version 300 es
out vec2 v_place;
void main() {
  v_place = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0;
  gl_Position = vec4(v_place, 1.0, 1.0);
}`;

export const skyFragmentShader = `${start}
in vec2 v_place;
/** Angle of a pixel of the screen. */
uniform float u_pixelAngle;
out vec4 colour;
${cloudShader}
${toneShader}
${pixelNoiseShader}

const vec3 SPACE = vec3(0.002);
/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;

void main() {
  vec3 ray = normalize(u_rays * vec3(v_place, 1.0));
  vec3 sun = sunAt(u_eyePlace);
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  vec3 light = SPACE + sunThrough(u_eyeHeight, ray.z) * inside * 20.0 * u_airShown + skySeen(ray, sun, true);
  colour = vec4(coloursOf(throughClouds(light, u_eyePlace, u_eyeHeight, ray, sun)) + (pixelNoise() - 0.5) / 255.0, 1.0);
}`;
