import { TILE_SIZE } from "@rando/engine";
import { placeShader } from "./view.ts";

/** Zoom levels held at once, each twice as wide as the one before. */
export const LEVELS = 8;
/** Tiles across the window of a level. */
export const SPAN = 4;
const SIZE = SPAN * TILE_SIZE;
/** Pieces held at once. */
export const PIECES = LEVELS * SPAN * SPAN;

/** Latitude up to which the relief was measured, in degrees, then its place on a flat map, from 0 in the north. */
const MEASURED = 85;
const EDGE = 0.5 - Math.asinh(Math.tan((MEASURED * Math.PI) / 180)) / (2 * Math.PI);

/** Reads the ground around the camera. Level 0 is the finest. */
export const groundShader = `
${placeShader}
const int LEVELS = ${LEVELS};
const int PIECES = ${PIECES};
const int SIZE = ${SIZE};
const int SPAN = ${SPAN};
/** Pixels across a piece. */
const int ACROSS = ${TILE_SIZE};
uniform highp sampler2DArray u_heights;
uniform vec4 u_windows[LEVELS];
uniform float u_pixels;
uniform int u_finest;

/** Whether the relief was measured at a place. Beyond, up to the poles, the ground is flat and open. */
bool measuredAt(vec2 place) { return abs(u_origin + place.y - 0.5) < 0.5 - ${EDGE}; }

vec2 pixelOf(vec2 place, int level) {
  float scale = u_pixels * exp2(-float(level));
  // From the last pixels that were measured to the pole, the ground goes on as it is.
  float edge = ${EDGE} + 1.5 / scale;
  place.y += max(edge - u_origin - place.y, 0.0) - max(u_origin + place.y - 1.0 + edge, 0.0);
  return place * scale + u_windows[level].xy;
}
/** Picture that holds the piece of a pixel. */
int pieceOf(ivec2 pixel, int level) {
  ivec2 slot = (pixel / ACROSS + ivec2(u_windows[level].zw)) % SPAN;
  return (((u_finest + LEVELS - level) % LEVELS) * SPAN + slot.y) * SPAN + slot.x;
}
/** Place in the pictures of the pieces. Reading between two pixels stops at the side of a piece, as the next one may hold nothing. */
vec3 onLevel(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level);
  return vec3(fract(pixel / float(ACROSS)), pieceOf(ivec2(pixel), level));
}
bool within(vec2 pixel) { return all(greaterThan(pixel, vec2(2.0))) && all(lessThan(pixel, vec2(SIZE - 2))); }
float pixelHeight(ivec2 pixel, int level) {
  return texelFetch(u_heights, ivec3(pixel % ACROSS, pieceOf(pixel, level)), 0).r;
}

/** Metres on the ground for a pixel. */
float pixelMetres(vec2 place, int level) { return metresAt(place) / u_pixels * exp2(float(level)); }

/** Seen from far away, slopes average out and mountains look flat. Real relief is rough at every scale, so it is raised to stay as rough. */
float raised(float pixel) { return max(1.0, pow(pixel / 80.0, 0.4)); }

/** Whether a height was measured. What is not known is far below everything. */
bool known(float height) { return height > -9999.0; }

/** Height of a place on a level. Beside a piece that is not there, the ground goes on as it is. */
float heightOn(vec2 place, int level) {
  vec2 pixel = pixelOf(place, level);
  if (!within(pixel)) return -99999.0;
  float own = pixelHeight(ivec2(pixel), level);
  if (!known(own)) return own;
  pixel -= 0.5;
  ivec2 corner = ivec2(floor(pixel));
  vec4 around = vec4(pixelHeight(corner, level), pixelHeight(corner + ivec2(1, 0), level), pixelHeight(corner + ivec2(0, 1), level), pixelHeight(corner + 1, level));
  around = mix(around, vec4(own), lessThan(around, vec4(-9999.0)));
  vec2 part = fract(pixel);
  vec2 rows = mix(around.xz, around.yw, part.x);
  return mix(rows.x, rows.y, part.y);
}

/** Finds the height of a place on the finest level that holds it, from one on. Says which one, or LEVELS when none does. */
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
  float pixel = pixelMetres(place, level);
  vec2 rise = vec2(0.0);
  vec2 sides = vec2(0.0);
  // The ground is read in one place of the program, as each one makes it longer to prepare.
  for (int i = 0; i < 4; i++) {
    float way = i % 2 == 0 ? 1.0 : -1.0;
    vec2 axis = i < 2 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    float there = heightOn(place + way * axis * pixel / metresAt(place), level);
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
    float found = textureLod(u_waters, onLevel(place, level), 0.0).r;
    // Tables hold 0 where nothing is known, and all that they tell from half on.
    if (found > 0.45) return clamp(2.0 * found - 1.0, 0.0, 1.0);
  }
  return 0.0;
}`;

/** Most light that is kept, 1 being that of the sun, or of an open sky, on ground that faces it. */
export const MOST = 1.6;

/** Reads what the ground receives, once it is worked out. */
export const receivedInShader = `
uniform mediump sampler2DArray u_lights;

/** What is kept, as shares: those of the sun and of the sky that the ground receives, with what slopes send to each other, then that of water. */
vec3 receivedIn(vec4 light) { return vec3(light.rg * light.rg * ${MOST.toFixed(1)}, light.b); }`;

/** The same at a place, from the finest piece that is lit there. */
export const receivedShader = `
${receivedInShader}
vec3 receivedFrom(vec2 place, vec3 sun) {
  for (int level = 0; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 light = textureLod(u_lights, onLevel(place, level), 0.0);
    if (light.a > 0.99) return receivedIn(light);
  }
  return vec3(max(sun.z, 0.0), 1.0, 0.0);
}`;

export const sunShader = `
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same in the whole view, or nothing once a time is chosen. */
uniform vec3 u_usualSun;

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }`;
