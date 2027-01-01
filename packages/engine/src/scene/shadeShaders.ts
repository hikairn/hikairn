import { float, TILE_SIZE } from "@hikairn/engine";
import { groundShader, MOST, sunShader, waterTableShader } from "./groundShaders.ts";

/**
 * Pixels of a level that light crosses, at most, before it looks at the next one. This is how much
 * ground has to be known around a place.
 */
export const LOOKED = 24;

/** Each of these fills one piece, once, for all the pictures that show it. */
const tileShader = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 u_tile;
uniform int u_ownLevel;
/**
 * Direction of the usual sun at the southern side of the piece. The other one is that of its
 * northern side, so pieces agree where they meet.
 */
uniform vec3 u_southernSun;
${groundShader}
${waterTableShader}
${sunShader}

/**
 * Part of the piece where a pixel is. The first and the last ones are on its sides, so two pieces
 * get the same light where they meet. They still belong to this one.
 */
vec2 insideOf(float pixels) {
  return clamp((gl_FragCoord.xy - 0.5) / (pixels - 1.0), 0.0001, 0.9999);
}

vec3 sunHere(vec2 place) {
  if (u_usualSun == vec3(0.0)) return sunAt(place);
  vec2 side = mix(u_usualSun.xy, u_southernSun.xy, (place.y - u_tile.y) / u_tile.z);
  // It is as high everywhere, even in a piece that holds both poles.
  return vec3(normalize(side) * length(u_usualSun.xy), u_usualSun.z);
}

/** Highest ground around, in meters. */
uniform float u_highest;

/**
 * Share of the sun that gets to a place, found along a ray that goes from there to the sun. Looks
 * from a level on, whose pixels are those of the picture to fill.
 */
float sunReaching(vec2 place, float height, vec3 sun, int from) {
  /** Looks this many times, first at a distance in pixels, then each time further. */
  const int LOOKS = 64;
  const float FIRST = 1.5;
  const float FURTHER = 1.14;
  /** Pixels by which the ray starts over the ground, so that it does not hide itself. */
  const float OVER = 0.15;
  /**
   * Part of the way that is as wide as the pixels to look at. The sun is not a point, so shadows
   * get softer with distance, and coarser heights are enough.
   */
  const float COARSER = 0.1;
  /** Width of the edge of a shadow: a part of the way, and one of a pixel. */
  const vec2 SOFT = vec2(0.025, 0.25);
  float pixel = pixelMeters(place, from);
  float raise = raised(pixel);
  float flatPart = max(length(sun.xy), 0.001);
  vec2 direction = sun.xy / flatPart / metersAt(place);
  float rise = sun.z / flatPart / raise;
  float reached = 1.0;
  float away = pixel * FIRST;
  for (int i = 0; i < LOOKS && reached > 0.0; i++) {
    float ray = height + pixel * OVER + away * rise;
    float soft = (away * SOFT.x + pixel * SOFT.y) / raise;
    // Nothing is left to stand in front of the sun.
    if (ray - u_highest > 0.5 * soft) break;
    int level = from + int(max(0.0, log2(COARSER * away / pixel)));
    reached = min(reached, 0.5 + (ray - groundHeight(place + direction * away, level)) / soft);
    away *= FURTHER;
  }
  return smoothstep(0.0, 1.0, reached);
}`;

/**
 * Puts together all that the ground receives: the sun, unless something stands in front of it, then
 * the sky.
 */
export const receivingShader = `${tileShader}
out vec2 light;

/**
 * Share of the light of the sky that hollows leave: those are lower than the ground around them,
 * which a coarser level tells.
 */
float outOfHollows(vec2 place, float height) {
  /** How dark they are. */
  const float DEPTH = 0.65;
  float pixel = pixelMeters(place, u_ownLevel);
  return 1.0 / (1.0
    + DEPTH * max(groundHeight(place, u_ownLevel + 2) - height, 0.0) * raised(pixel) / pixel);
}

void main() {
  vec2 inside = insideOf(${float(TILE_SIZE)});
  vec2 place = u_tile.xy + inside * u_tile.z;
  float water = waterIn(place, u_ownLevel);
  vec3 sun = sunHere(place);
  float height = groundHeight(place, u_ownLevel);
  vec3 normal = normalAt(place, u_ownLevel);
  float open = outOfHollows(place, height);
  // Lakes are flat, whatever the measures say. Their shores are where water covers about half of a
  // pixel.
  normal = normalize(mix(normal, vec3(0.0, 0.0, 1.0), smoothstep(0.3, 0.7, water)));
  float facing = max(dot(normal, sun), 0.0);
  if (facing > 0.0) facing *= sunReaching(place, height, sun, u_ownLevel);
  // A side sees less of the sky as it is steeper.
  vec2 received = vec2(facing, open * (0.5 + 0.5 * normal.z));
  // As square roots, so that the shade keeps as many steps as the light.
  light = sqrt(received / ${float(MOST)});
}`;
