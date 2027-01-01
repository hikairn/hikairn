import { float, TILE_SIZE, toTile } from "@hikairn/engine";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 8;
/** Tiles across the window of a level. */
export const SPAN = 4;
const SIZE = SPAN * TILE_SIZE;

/**
 * Latitude up to which the relief was measured, in degrees, then its place on a flat map, from 0 in
 * the north.
 */
const MEASURED = 85;
const [, EDGE] = toTile([0, MEASURED], 0);

/** Tells where the relief was measured. Beyond, up to the poles, the ground goes on as it is. */
export const measuredShader = `
${placeShader}
bool measuredAt(vec2 place) { return abs(u_origin + place.y - 0.5) < 0.5 - ${EDGE}; }

/** How far south the last row that was measured is from a row beyond it, for pixels this wide. */
float toMeasured(float row, float pixel) {
  float edge = ${EDGE} + 1.5 * pixel;
  return max(edge - u_origin - row, 0.0) - max(u_origin + row - 1.0 + edge, 0.0);
}`;

/** Reads the heights of one piece. */
export const pieceShader = `
/** Pixels across a piece. */
const int ACROSS = ${TILE_SIZE};
uniform highp sampler2DArray u_heights;
/** Some phones cannot read between two heights by themselves. */
uniform bool u_linearHeights;

float heightIn(vec2 pixel, int layer) {
  if (u_linearHeights) return textureLod(u_heights, vec3(pixel / float(ACROSS), layer), 0.0).r;
  pixel -= 0.5;
  ivec2 corner = ivec2(floor(pixel));
  vec4 around;
  for (int i = 0; i < 4; i++)
    around[i] = texelFetch(
      u_heights, ivec3(clamp(corner + ivec2(i % 2, i / 2), 0, ACROSS - 1), layer), 0).r;
  vec2 part = fract(pixel);
  vec2 rows = mix(around.xz, around.yw, part.x);
  return mix(rows.x, rows.y, part.y);
}`;

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${measuredShader}
const int LEVELS = ${LEVELS};
const int SIZE = ${SIZE};
const int SPAN = ${SPAN};
/** Height of what is not known, below everything. */
const float UNKNOWN = -99999.0;
/** Where the window of each level starts, then the picture that holds each of its pieces, or -1. */
uniform vec2 u_windows[LEVELS];
uniform ivec4 u_layers[${(LEVELS * SPAN * SPAN) / 4}];
uniform float u_pixels;
${pieceShader}

vec2 pixelOf(vec2 place, int level) {
  float scale = u_pixels * exp2(-float(level));
  place.y += toMeasured(place.y, 1.0 / scale);
  return place * scale + u_windows[level];
}
/** Picture that holds the piece of a pixel, or -1. */
int layerOf(ivec2 pixel, int level) {
  ivec2 cell = pixel / ACROSS;
  int slot = (level * SPAN + cell.y) * SPAN + cell.x;
  return u_layers[slot / 4][slot % 4];
}
/**
 * Place in the pictures of the pieces. Reading between two pixels stops at the side of a piece, as
 * the next one may hold nothing.
 */
vec3 onLevel(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level);
  return vec3(fract(pixel / float(ACROSS)), layerOf(ivec2(pixel), level));
}
bool within(vec2 pixel) {
  return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2)));
}
float pixelHeight(ivec2 pixel, int level) {
  int layer = layerOf(pixel, level);
  return layer < 0 ? UNKNOWN : texelFetch(u_heights, ivec3(pixel % ACROSS, layer), 0).r;
}

/** Meters on the ground for a pixel. */
float pixelMeters(vec2 place, int level) { return metersAt(place) / u_pixels * exp2(float(level)); }

/** Pixels wider than this average out the slopes, in meters. */
const float ROUGH = 80.0;
/**
 * Seen from far away, mountains would then look flat. Real relief is rough at every scale, so it is
 * raised to stay as rough.
 */
float raised(float pixel) { return max(1.0, pow(pixel / ROUGH, 0.4)); }

bool known(float height) { return height > UNKNOWN; }

/** Height of a place on a level. Beside a piece that is not there, the ground goes on as it is. */
float heightOn(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level);
  if (!within(pixel)) return UNKNOWN;
  // Only seams need samples from more than one texture layer.
  vec2 local = mod(pixel, float(ACROSS));
  if (all(greaterThanEqual(local, vec2(0.5)))
    && all(lessThanEqual(local, vec2(float(ACROSS) - 0.5)))) {
    int layer = layerOf(ivec2(pixel), level);
    return layer < 0 ? UNKNOWN : heightIn(local, layer);
  }
  pixel -= 0.5;
  ivec2 corner = ivec2(floor(pixel));
  vec4 around = vec4(
    pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level),
    pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
  vec2 part = fract(pixel);
  float own = around[(part.x >= 0.5 ? 1 : 0) + (part.y >= 0.5 ? 2 : 0)];
  if (!known(own)) return own;
  around = mix(around, vec4(own), lessThanEqual(around, vec4(UNKNOWN)));
  vec2 rows = mix(around.xz, around.yw, part.x);
  return mix(rows.x, rows.y, part.y);
}

/**
 * Finds the height of a place on the finest level that holds it, from one on. Says which one, or
 * LEVELS when none does.
 */
int findHeight(vec2 place, int from, out float height) {
  for (int level = max(from, 0); level < LEVELS; level++) {
    height = heightOn(place, level);
    if (known(height)) return level;
  }
  height = 0.0;
  return LEVELS;
}

float groundHeight(vec2 place, int from) {
  float height;
  findHeight(place, from, height);
  return height;
}

/** Side that the ground turns: east, south and up. */
vec3 normalAt(vec2 place, int from) {
  float here;
  int level = findHeight(place, from, here);
  if (level == LEVELS) return vec3(0.0, 0.0, 1.0);
  float pixel = pixelMeters(place, level);
  vec2 rise = vec2(0.0);
  vec2 sides = vec2(0.0);
  // The ground is read in one place of the program, as each one makes it longer to prepare.
  for (int i = 0; i < 4; i++) {
    float way = i % 2 == 0 ? 1.0 : -1.0;
    vec2 axis = i < 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    float there = heightOn(place + way * axis * pixel / metersAt(place), level);
    // Beside what is not there, the other side counts for both.
    if (!known(there)) continue;
    rise += way * axis * (there - here);
    sides += axis;
  }
  return normalize(vec3(-rise / max(sides, 1.0) * raised(pixel) / pixel, 1.0));
}`;

export const waterTableShader = `
uniform mediump sampler2DArray u_waters;
/** Share of the ground that water covers at a place. */
float waterIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec3 held = onLevel(place, level);
    if (held.z >= 0.0) return textureLod(u_waters, held, 0.0).r;
  }
  return 0.0;
}`;

/** Most light that is kept, 1 being that of the sun, or of an open sky, on ground that faces it. */
export const MOST = 1.6;

/** Reads what the ground receives, once it is worked out. */
export const receivedInShader = `
uniform mediump sampler2DArray u_lights;

/**
 * What is kept, as shares: those of the sun and of the sky that the ground receives, with what
 * slopes send to each other.
 */
vec2 receivedIn(vec2 light) { return light * light * ${float(MOST)}; }`;

/** The same at a place, from the finest piece that is lit there. */
export const receivedShader = `
${receivedInShader}
vec2 receivedFrom(vec2 place, vec3 sun) {
  for (int level = 0; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec3 held = onLevel(place, level);
    vec2 light = textureLod(u_lights, held, 0.0).rg;
    // No ground is without any light from the sky, so this one is not lit yet.
    if (held.z >= 0.0 && light.g > 0.0) return receivedIn(light);
  }
  return vec2(max(sun.z, 0.0), 1.0);
}`;

export const sunShader = `
/** Where the sun is, seen from the center of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same in the whole view, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) {
  return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun;
}`;
