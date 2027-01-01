import { float, terrariumShader } from "@hikairn/engine";
import { airShader, skyAndAirShader } from "./airShaders.ts";
import { contourShader } from "./contourShader.ts";
import { coverShader } from "./Cover.ts";
import { forecastShader } from "./Forecast.ts";
import { measuredShader, pieceShader, receivedInShader, sunShader } from "./groundShaders.ts";
import { SQUARES } from "./MapRelief.ts";
import { BORDER } from "./Surface.ts";
import { toneShader } from "./tone.ts";
import { placeShader, projectShader } from "./view.ts";

/**
 * Noise that changes from a pixel of the screen to the next, and averages out over a few of them.
 * It is as much as a step between two shades, which it hides.
 */
const pixelNoiseShader = `
float pixelNoise() {
  return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5)
    / 255.0;
}`;

/**
 * Corners across the mesh of a tile: those of its squares, and one more on each side for what hangs
 * from it.
 */
export const CORNERS = SQUARES + 3;
/** Each tile is drawn as many times, for a quarter of it, then squares of the mesh across a quarter. */
export const QUARTERS = 4;
export const HALF = (CORNERS - 1) / 2;

const start = `#version 300 es
precision highp float;
precision highp int;
${placeShader}
${sunShader}
${projectShader}
${airShader}
${skyAndAirShader}`;

/** What the places of the ground tell its pixels, in relief or not. */
const passed = (way: "in" | "out") => `
/** Place in the tile, then from the origin. */
${way} vec4 v_place;
/** Way from the eye as felt there, in meters, then height. */
${way} vec4 v_way;
/** Light of the sun on ground that faces it, then share of it that flat ground gets. */
${way} vec4 v_sun;
${way} vec3 v_sky;
${way} vec3 v_added;
${way} vec3 v_clear;
/** The sky that water mirrors, and how much of it. */
${way} vec4 v_mirrored;
/**
 * The tile in the piece of ground that lights it: its corner, its width, then the picture of the
 * piece, or -1 when there is none.
 */
flat ${way} vec4 v_piece;`;

/**
 * Places the ground, and works out all that changes slowly from a place to the next: the light of
 * the hour, the air, what water mirrors.
 */
export const groundVertexShader = `${start}
${terrariumShader}
/** North west corner of the tile, and its width. */
uniform vec3 u_tile;
uniform sampler2D u_ground;
/** How far the sides of the tile hang, in meters, to hide any gap with the next one. */
uniform float u_hanging;
/**
 * Whether to draw, instead of the tile, what goes on from it to a pole: 1 for the south, -1 for the
 * north, 0 for neither.
 */
uniform float u_pole;
uniform vec4 u_pieces[${QUARTERS}];

${passed("out")}

/** Tiles from the last one after which the pole is close, then as good as reached. */
const vec2 POLE = vec2(3.0, 9.0);
/** Share of the light that still water mirrors, seen from straight above. */
const float MIRROR = 0.02;

void main() {
  ivec2 corner =
    ivec2(gl_VertexID % ${CORNERS}, gl_VertexID / ${CORNERS})
      + ivec2(gl_InstanceID % 2, gl_InstanceID / 2) * ${HALF} - 1;
  // To a pole, all that the last row holds is stretched.
  v_piece = u_pieces[u_pole == 0.0 ? gl_InstanceID : gl_InstanceID % 2 + int(u_pole + 1.0)];
  ivec2 inside = clamp(corner, 0, ${SQUARES});
  vec2 part = vec2(inside) / ${float(SQUARES)};
  vec2 place = u_tile.xy + part * u_tile.z;
  if (u_pole != 0.0) {
    float beyond = corner.y > ${SQUARES} ? POLE.y : POLE.x * part.y;
    part.y = max(u_pole, 0.0);
    inside.y = int(part.y) * ${SQUARES};
    place.y = u_tile.y + (part.y + u_pole * beyond) * u_tile.z;
  }
  float height = heightOf(texelFetch(u_ground, inside + ${BORDER}, 0));
  vec3 point = pointAt(place, height);
  gl_Position =
    screenOf(corner == inside || u_pole != 0.0 ? point : pointAt(place, height - u_hanging));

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
  // Lakes and seas are still: they keep the color of the map, and mirror the sky as much as they
  // are seen from the side.
  v_mirrored = vec4(skySeen(vec3(ray.xy, max(-ray.z, 0.01)), sun, false),
    MIRROR + (1.0 - MIRROR) * pow(1.0 - clamp(-ray.z, 0.0, 1.0), 5.0));
}`;

/**
 * Places a quarter of a tile on the flat map. The camera is above its center, and there is no air
 * in between.
 */
export const flatVertexShader = `#version 300 es
precision highp float;
precision highp int;
${placeShader}
${sunShader}
${airShader}
${pieceShader}
uniform mat4 u_toScreen;
uniform vec3 u_tile;
uniform vec4 u_pieces[${QUARTERS}];
uniform float u_meters;
uniform float u_reach;
${passed("out")}

void main() {
  v_piece = u_pieces[gl_InstanceID];
  vec2 part = 0.5 * vec2(gl_InstanceID % 2 + gl_VertexID % 2, gl_InstanceID / 2 + gl_VertexID / 2);
  vec2 place = u_tile.xy + part * u_tile.z;
  float height = v_piece.w < 0.0 ? 0.0
    : heightIn((v_piece.xy + part * v_piece.z) * float(ACROSS), int(v_piece.w));
  vec3 sun = sunAt(place);
  gl_Position = u_toScreen * vec4(place, 0.0, 1.0);
  v_place = vec4(part, place);
  v_way = vec4(place * u_meters, -u_reach * u_meters, height);
  v_sun = vec4(sunLight(height, sun), max(sun.z, 0.0));
  v_sky = skyLight(height, sun);
  v_added = vec3(0.0);
  v_clear = vec3(1.0);
  v_mirrored = vec4(0.0);
}`;

/**
 * Gives the ground its color: what the map paints, in the light that this place receives, seen
 * through the air. The flat map is already painted on the screen, and the other one on each tile.
 */
export const groundFragmentShader = (flat: boolean) => `#version 300 es
precision highp float;
precision highp int;
${passed("in")}
/** What the map paints. */
uniform sampler2D u_painted;
uniform vec3 u_tile;
uniform float u_meters;
uniform float u_reach;
out vec4 color;
${measuredShader}
${pieceShader}
${receivedInShader}
uniform mediump sampler2DArray u_waters;
${contourShader}
${coverShader}
${forecastShader}
${toneShader}
${pixelNoiseShader}

/** Least light on the colors of the forecast. */
const float SHINES = 0.5;

void main() {
  // On the flat map, everything is as far as the center.
  float distance = ${flat ? "-v_way.z" : "length(v_way.xyz)"};
  vec2 inside = v_piece.xy + v_place.xy * v_piece.z;
  bool lit = v_piece.w >= 0.0;
  if (lit) {
    float across = v_piece.z / u_tile.z;
    inside.y += across
      * toMeasured(u_tile.y + v_place.y * u_tile.z, 1.0 / (across * float(ACROSS)));
  }
  // The first and the last pixels of a light are on the sides of its piece.
  vec2 light = texture(u_lights,
    vec3((inside * float(ACROSS - 1) + 0.5) / float(ACROSS), max(v_piece.w, 0.0))).rg;
  vec2 received = lit ? receivedIn(light) : vec2(v_sun.a, 1.0);
  float water = texture(u_waters, vec3(inside, max(v_piece.w, 0.0))).r;
  // Nothing is laid on ground that is not there yet.
  if (!lit) water = 1.0;
  vec3 painted = ${flat ? "texelFetch(u_painted, ivec2(gl_FragCoord.xy), 0)" : "texture(u_painted, vec2(v_place.x, 1.0 - v_place.y))"}.rgb;
  float height = lit && (u_contours.z > 0.0 || u_forecastPlace.w >= 0.0)
    ? heightIn(inside * float(ACROSS), int(v_piece.w)) : v_way.w;
  float hidden;
  vec3 own = lightIn(covered(
    forecastOn(painted, v_place.xy, inside, v_piece, height, water, hidden), v_place.zw, distance));
  if (lit && u_contours.z > 0.0)
    own = mix(own, lightIn(u_contour), contourAt(height, v_way.xyz, distance) * (1.0 - water));
  vec3 around = v_sun.rgb * received.x + v_sky * received.y;
  // The colors of the forecast shine by themselves at night.
  around = mix(around, max(around, vec3(SHINES)), hidden);
  vec3 seen = mix(own * around, v_mirrored.rgb, v_mirrored.a * water);
  color = vec4(colorsOf(seen * v_clear + v_added) + pixelNoise(), 1.0);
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
out vec4 color;
${toneShader}
${pixelNoiseShader}

const vec3 SPACE = vec3(0.002);
/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;
/** Its light in the sky, far weaker than the real one, which no screen could show. */
const float SUN_LIGHT = 20.0;

void main() {
  vec3 ray = normalize(u_rays * vec3(v_place, 1.0));
  vec3 sun = sunAt(u_eyePlace);
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  vec3 light = SPACE + sunThrough(u_eyeHeight, ray.z) * inside * SUN_LIGHT * u_airShown
    + skySeen(ray, sun, true);
  color = vec4(colorsOf(light) + pixelNoise(), 1.0);
}`;
