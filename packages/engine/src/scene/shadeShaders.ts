import { TILE_SIZE } from "@hikairn/engine";
import { SUMMIT } from "./airShaders.ts";
import { groundShader, MOST, sunShader, waterTableShader } from "./groundShaders.ts";

/** Side of the picture of what is around a piece while it is lit. That light changes slowly from a place to the next. */
export const AROUND_SIZE = 64;
/** Pixels of a level that light crosses, at most, before it looks at the next one. This is how much ground has to be known around a place. */
export const LOOKED = 24;

/** Each of these fills one piece, once, for all the pictures that show it. */
const tileShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform vec3 u_tile;
uniform int u_ownLevel;
/** Direction of the usual sun at the southern side of the piece. The other one is that of its northern side, so pieces agree where they meet. */
uniform vec3 u_southernSun;
${groundShader}
${waterTableShader}
${sunShader}

vec3 sunHere(vec2 place) { return u_usualSun == vec3(0.0) ? sunAt(place) : normalize(mix(u_usualSun, u_southernSun, (place.y - u_tile.y) / u_tile.z)); }`;

/**
 * Looks all around for the light of the sky and of the slopes in view, which is what fills the shade: a slope in the sun or a glacier in front
 * of it makes it paler, a dark and closed valley does not.
 */
export const aroundLightShader = `${tileShader}
/** Two numbers in each, as a program that writes several pictures takes twice as long to prepare. */
out uvec4 packed;

/** Share of the light that the ground of a place sends back. Water is darker. */
float sentBackBy(vec2 place, int from) { return mix(0.2, 0.05, waterIn(place, from)); }

const int SIDES = 12;

/** Even light between two heights over the horizon, in radians, in one direction out of SIDES: the sum of its directions, then how much there is. */
vec4 between(vec2 direction, float low, float high) {
  float flatPart = 0.5 * (high - low) + 0.25 * (sin(2.0 * high) - sin(2.0 * low));
  float top = sin(high);
  float bottom = sin(low);
  return vec4(direction * flatPart, 0.5 * (top * top - bottom * bottom), top - bottom) * 2.0 / float(SIDES);
}

/** Looks around a place, from the ground at its feet up to the sky. \`reached\` is how much of the sun gets there. */
void lookAround(vec2 place, float height, vec3 sun, float reached) {
  /** Share of the light of the sky that ground gets on average. */
  const float OPEN = 0.8;
  float metres = metresAt(place);
  float finest = pixelMetres(place, u_ownLevel);
  float raise = raised(finest);
  vec3 own = normalAt(place, u_ownLevel + 2);
  float lit = reached * max(dot(own, sun), 0.0);
  float feet = sentBackBy(place, u_ownLevel);
  vec4 fromSky = vec4(0.0);
  vec4 fromGround = vec4(0.0);
  float paleness = 0.0;
  for (int side = 0; side < SIDES; side++) {
    float angle = (float(side) + 0.5) * 6.2831853 / float(SIDES);
    vec2 direction = vec2(cos(angle), sin(angle));
    // The ground at its feet, then each slope in front above those before it.
    float seen = atan(-dot(own.xy, direction), own.z);
    vec4 below = feet * between(direction, -1.5707963, seen);
    fromGround += lit * below;
    fromSky += OPEN * below;
    paleness += feet / float(SIDES);
    float away = finest * 4.0;
    vec2 before = vec2(0.0, height);
    for (int i = 0; i < 10; i++) {
      int level = u_ownLevel + int(max(0.0, log2(away / finest * 0.25)));
      vec2 there = place + direction / metres * away;
      float top = groundHeight(there, level);
      float rise = atan((top - height) * raise, away);
      vec2 slope = vec2((top - before.y) * raise, away - before.x);
      before = vec2(away, top);
      away *= 1.8;
      if (rise <= seen) continue;
      vec4 light = sentBackBy(there, level) * between(direction, seen, rise);
      vec2 normal = normalize(slope);
      fromGround += max(dot(vec3(-direction * normal.x, normal.y), sun), 0.0) * light;
      fromSky += OPEN * light;
      seen = rise;
    }
    // A clear sky is brighter on the side of the sun.
    fromSky += (1.0 + 0.5 * dot(direction, sun.xy)) * between(direction, seen, 1.5707963);
  }
  // Light goes from slope to slope until it finds the sky, longer in a closed valley and over snow.
  float closed = clamp(1.0 - 0.5 * fromSky.w, 0.0, 1.0);
  fromGround /= 1.0 - paleness * closed;
  packed = uvec4(packHalf2x16(fromSky.xy), packHalf2x16(fromSky.zw), packHalf2x16(fromGround.xy), packHalf2x16(fromGround.zw));
}

void main() {
  vec2 place = u_tile.xy + v_place * u_tile.z;
  float pixel = pixelMetres(place, u_ownLevel) * float(${TILE_SIZE / AROUND_SIZE});
  vec3 sun = sunHere(place);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metresAt(place);
  float height = groundHeight(place, u_ownLevel);
  float highest = -10000.0;
  float away = pixel;
  for (int i = 0; i < 40; i++) {
    int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.5)));
    highest = max(highest, groundHeight(place + direction * away, level) - away * sun.z / flatPart);
    if (highest >= height + 0.5 * pixel) break;
    away *= 1.2;
  }
  lookAround(place, height, sun, smoothstep(-0.5 * pixel, 0.5 * pixel, height - highest));
}`;

/**
 * Puts together all that the ground receives: the sun, unless something stands in front of it, then the sky and the light of the slopes around.
 * In the shade, each side of a rock gets what is in front of it: the open sky, or a slope in the sun.
 */
export const receivedShader = `${tileShader}
uniform highp usampler2D u_around;
out vec4 light;

/**
 * Light that comes to a place from all around: the sum of its directions, then how much there is. Light from a whole open sky is
 * (0, 0, 1, 2), and gives 1 to flat ground.
 */
struct Around {
  vec4 sky;
  vec4 ground;
};

Around aroundHere(vec2 inside) {
  vec2 place = inside * ${AROUND_SIZE.toFixed(1)} - 0.5;
  ivec2 corner = ivec2(floor(place));
  Around around = Around(vec4(0.0), vec4(0.0));
  for (int i = 0; i < 4; i++) {
    ivec2 step = ivec2(i % 2, i / 2);
    vec2 share = mix(1.0 - fract(place), fract(place), vec2(step));
    uvec4 found = texelFetch(u_around, clamp(corner + step, ivec2(0), ivec2(${AROUND_SIZE - 1})), 0);
    around.sky += share.x * share.y * vec4(unpackHalf2x16(found.x), unpackHalf2x16(found.y));
    around.ground += share.x * share.y * vec4(unpackHalf2x16(found.z), unpackHalf2x16(found.w));
  }
  return around;
}

/** What a side gets of it. This is exact for an even light, from everywhere or from half of the directions. */
float gotFrom(vec4 light, vec3 side) { return max(0.25 * light.w + 0.5 * dot(side, light.xyz), 0.0); }

/** Share of the sun that gets to a place, found along a ray that goes from there to the sun. */
float sunReaching(vec2 place, float height, vec3 sun) {
  float pixel = pixelMetres(place, u_ownLevel);
  float raise = raised(pixel);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metresAt(place);
  float rise = sun.z / flatPart / raise;
  float reached = 1.0;
  float away = pixel * 1.5;
  for (int i = 0; i < 64; i++) {
    float ray = height + pixel * 0.15 + away * rise;
    if (ray > ${SUMMIT.toFixed(1)}) break;
    // The sun is not a point, so shadows get softer with distance, and coarser heights are enough.
    int level = u_ownLevel + int(max(0.0, log2(away / pixel * 0.1)));
    reached = min(reached, 0.5 + raise * (ray - groundHeight(place + direction * away, level)) / (away * 0.025 + pixel * 0.25));
    if (reached <= 0.0) break;
    away *= 1.14;
  }
  return smoothstep(0.0, 1.0, reached);
}

const ivec2 WAYS[8] = ivec2[8](ivec2(1, 0), ivec2(1, 1), ivec2(0, 1), ivec2(-1, 1), ivec2(-1, 0), ivec2(-1, -1), ivec2(0, -1), ivec2(1, -1));

/** Share of the light from around that hollows leave, those too fine for what is known of the surroundings. */
float outOfHollows(vec2 place, float height, vec3 normal) {
  ivec2 pixel = ivec2(pixelOf(place, u_ownLevel));
  float metres = pixelMetres(place, u_ownLevel);
  float raise = raised(metres);
  float open = 0.0;
  for (int side = 0; side < 8; side++) {
    float away = length(vec2(WAYS[side])) * metres;
    float ownRise = -dot(normal.xy, normalize(vec2(WAYS[side]))) / normal.z;
    float steepest = 0.0;
    for (int far = 1; far <= 4; far *= 2) {
      float top = pixelHeight(clamp(pixel + far * WAYS[side], ivec2(0), ivec2(SIZE - 1)), u_ownLevel);
      if (known(top)) steepest = max(steepest, (top - height) * raise / (away * float(far)) - ownRise);
    }
    open += 0.125 / (1.0 + steepest * steepest);
  }
  return open;
}

void main() {
  // The first and the last pixels are on the sides, so two pieces get the same light where they meet. They still belong to this one.
  vec2 inside = clamp((gl_FragCoord.xy - 0.5) / ${(TILE_SIZE - 1).toFixed(1)}, 0.0001, 0.9999);
  vec2 place = u_tile.xy + inside * u_tile.z;
  float water = waterIn(place, u_ownLevel);
  vec3 sun = sunHere(place);
  if (!measuredAt(place)) {
    light = vec4(sqrt(vec2(max(sun.z, 0.0), 1.0) / ${MOST.toFixed(1)}), water, 1.0);
    return;
  }
  float height = groundHeight(place, u_ownLevel);
  vec3 normal = normalAt(place, u_ownLevel);
  float open = outOfHollows(place, height, normal);
  // Lakes are flat, whatever the measures say.
  normal = normalize(mix(normal, vec3(0.0, 0.0, 1.0), smoothstep(0.3, 0.7, water)));
  float facing = max(dot(normal, sun), 0.0);
  if (facing > 0.0) facing *= sunReaching(place, height, sun);
  Around around = aroundHere(inside);
  vec2 received = vec2(facing, 0.0) + open * vec2(gotFrom(around.ground, normal), gotFrom(around.sky, normal));
  // As square roots, so that the shade keeps as many steps as the light.
  light = vec4(sqrt(received / ${MOST.toFixed(1)}), water, 1.0);
}`;
