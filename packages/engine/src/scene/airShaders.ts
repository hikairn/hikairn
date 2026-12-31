import { float } from "@hikairn/engine";
import { sunShader } from "./groundShaders.ts";
import { LUMINANCE } from "./tone.ts";
import { placeShader } from "./view.ts";

/** Sizes of the tables, in pixels. */
export const CLEAR = [256, 64] as const;
export const GLOW = [32, 32] as const;
export const SKY_LIGHT = [64, 32] as const;
export const SKY = [96, 128] as const;

/**
 * Altitudes of the sun in the table of the light of the sky, in degrees. It is night below the
 * lowest one.
 */
export const LOWEST = -18;
export const HIGHEST = 90;
/** Height of Everest, the highest ground, in meters. */
export const SUMMIT = 8849;

/**
 * What the air does to light. This is the model of Unreal Engine, by Sébastien Hillaire: "A
 * Scalable and Production Ready Sky and Atmosphere Rendering Technique", 2020. Its tables hold for
 * any place, any hour and any height, so they are computed once.
 */
export const airShader = `
/**
 * Light scattered per meter at sea level, for red, green and blue. Molecules scatter blue the most.
 * Dust and water scatter every color, mostly forward, and absorb a little: over the whole height of
 * the air, they stop 8 % of the light, as on a fine day over the valleys.
 */
const vec3 MOLECULES = vec3(5.8e-6, 13.6e-6, 33.1e-6);
const float HAZE = 7e-5;
const float HAZE_LOST = 7.5e-5;
/** Ozone absorbs orange the most, hence the blue hour. */
const vec3 OZONE = vec3(3.06e-6, 1.69e-6, 0.0);
/**
 * Heights over which molecules, then haze, get rarer. Summits stand above most of the haze, hence
 * their deep blue sky.
 */
const vec2 THINNING = vec2(8000.0, 1200.0);
const float TOP = 80000.0;
/** Height where there is the most ozone, and how far from it there is some. */
const vec2 OZONE_LAYER = vec2(25000.0, 15000.0);

uniform sampler2D u_clearTable;
uniform sampler2D u_glowTable;
uniform sampler2D u_skyLightTable;
/** Light of the sun before it crosses the air, for how much the eye is open. */
uniform vec3 u_sunOutside;

/** Sine of the angle between the middle of the sun and its edge, as seen from the ground. */
const float SUN_EDGE = 0.005;
/** Share of its color that the light of the sky keeps. The eye adapts to the blue of the shade. */
const float KEPT_BLUE = 0.8;

/** Light of the moon spread by the sky. It comes from everywhere, so a night has no shadow. */
const vec3 MOONLIGHT = vec3(0.035, 0.045, 0.07);

/** Place of a value from 0 to 1 in a table, whose ends are the middle of its first and last pixels. */
vec2 inTable(vec2 place, vec2 size) { return (clamp(place, 0.0, 1.0) * (size - 1.0) + 0.5) / size; }

/** Distance to the horizon at sea level. */
float toHorizon(float height) { return sqrt(height * (2.0 * EARTH_RADIUS + height)); }

/** How far up a line that touches the horizon goes, which is down. */
float horizonAt(float height) { return -toHorizon(height) / (EARTH_RADIUS + height); }

float toTop(float height, float rise) {
  float along = (EARTH_RADIUS + height) * rise;
  return sqrt(max(along * along + (TOP - height) * (2.0 * EARTH_RADIUS + TOP + height), 0.0))
    - along;
}

vec2 clearPlace(float height, float rise) {
  float horizon = toHorizon(height);
  float longest = toHorizon(TOP);
  float shortest = TOP - height;
  return vec2((toTop(height, rise) - shortest) / (horizon + longest - shortest), horizon / longest);
}

/** Share of the light of the sun that reaches some height. */
vec3 sunThrough(float height, float rise) {
  float inside = clamp(height, 0.0, TOP);
  float horizon = horizonAt(inside);
  // The sun is a disc, which the Earth hides little by little.
  return smoothstep(-SUN_EDGE, SUN_EDGE, rise - horizon)
    * textureLod(
      u_clearTable, inTable(clearPlace(inside, max(rise, horizon)), vec2(${CLEAR})), 0.0).rgb;
}

/** Light that has already been scattered several times. */
vec3 glowAt(float height, float rise) {
  return textureLod(
    u_glowTable, inTable(vec2(rise * 0.5 + 0.5, height / TOP), vec2(${GLOW})), 0.0).rgb;
}

/** Light of the sun on a slope that faces it, 1 being open flat ground in the usual light. */
vec3 sunLight(float height, vec3 sun) { return u_sunOutside * sunThrough(height, sun.z); }

/** Light of the whole sky on flat ground. */
vec3 skyLight(float height, vec3 sun) {
  float altitude =
    (degrees(asin(clamp(sun.z, -1.0, 1.0))) - ${float(LOWEST)}) / ${float(HIGHEST - LOWEST)};
  vec2 place = inTable(vec2(altitude, clamp(height, 0.0, ${float(SUMMIT)}) / ${float(SUMMIT)}),
    vec2(${SKY_LIGHT[0]}, ${SKY_LIGHT[1] / 2}));
  vec3 light = u_sunOutside * textureLod(u_skyLightTable, vec2(place.x, place.y * 0.5), 0.0).rgb;
  return mix(vec3(dot(light, vec3(${LUMINANCE}))), light, KEPT_BLUE) + MOONLIGHT;
}`;

/** Follows a line through the air. A shader that uses it says where the sun shines. */
const lineShader = `
struct Air {
  /** Light it sends to the eye, for a sun of 1. */
  vec3 light;
  /** Share of what is behind that still gets through. */
  vec3 clear;
};

/** Share of the sun that gets to a point of the line. */
float sunInAir(float away, float height);

float heightAlong(float height, float rise, float away) {
  float radius = EARTH_RADIUS + height;
  float added = away * (away + 2.0 * radius * rise);
  return max(height + added / (sqrt(max(radius * radius + added, 0.0)) + radius), 0.0);
}

/** Average density between two heights, exact as long as the height changes evenly. */
float density(float from, float to, float thinning) {
  float change = (to - from) / thinning;
  return exp(-from / thinning) * (abs(change) < 0.001 ? 1.0 : (1.0 - exp(-change)) / change);
}

struct Medium {
  /** Densities of molecules and of haze, compared to sea level. */
  vec2 amounts;
  vec3 scattered;
  vec3 lost;
};

/** The air of a step, from one height to another. */
Medium airBetween(float from, float to) {
  vec2 amounts = vec2(density(from, to, THINNING.x), density(from, to, THINNING.y));
  float ozone = max(1.0 - abs(0.5 * (from + to) - OZONE_LAYER.x) / OZONE_LAYER.y, 0.0);
  return Medium(amounts, MOLECULES * amounts.x + HAZE * amounts.y,
    MOLECULES * amounts.x + HAZE_LOST * amounts.y + OZONE * ozone);
}

/** \`toward\` is the cosine of the angle with the sun, and \`share\` how much of the air counts. */
Air airAlong(float height, float rise, float from, float to, int steps, float share, float toward,
  vec3 sun) {
  // How much haze sends light forward, from 0 for evenly to 1.
  const float SPREAD = 0.8;
  float molecules = 3.0 / (16.0 * PI) * (1.0 + toward * toward);
  float haze = 3.0 / (8.0 * PI) * (1.0 - SPREAD * SPREAD) * (1.0 + toward * toward)
    / ((2.0 + SPREAD * SPREAD) * pow(1.0 + SPREAD * SPREAD - 2.0 * SPREAD * toward, 1.5));
  Air air = Air(vec3(0.0), vec3(1.0));
  float size = (to - from) / float(steps);
  float before = heightAlong(height, rise, from);
  for (int i = 0; i < steps; i++) {
    float middle = from + (float(i) + 0.5) * size;
    float at = heightAlong(height, rise, middle);
    float after = heightAlong(height, rise, middle + 0.5 * size);
    Medium medium = airBetween(before, after);
    before = after;
    float sunRise = ((EARTH_RADIUS + height) * sun.z + middle * toward) / (EARTH_RADIUS + at);
    vec3 light = sunInAir(middle, at) * sunThrough(at, sunRise)
      * (MOLECULES * medium.amounts.x * molecules + HAZE * medium.amounts.y * haze)
      + glowAt(at, sunRise) * medium.scattered;
    vec3 clear = exp(-medium.lost * size * share);
    air.light += air.clear * light * (1.0 - clear) / medium.lost;
    air.clear *= clear;
  }
  return air;
}`;

const target = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
layout(location = 0) out vec4 color;`;

/** Looks in directions all around, SIDES times SIDES of them. */
const aroundShader = `
const int SIDES = 8;
float turnOf(int i) { return 2.0 * PI * (float(i % SIDES) + 0.5) / float(SIDES); }
/** Place of a direction among those from the first to the last height, from 0 to 1. */
float shareOf(int i) { return (float(i / SIDES) + 0.5) / float(SIDES); }
vec3 rayTo(float turn, float rise) {
  return vec3(vec2(cos(turn), sin(turn)) * sqrt(1.0 - rise * rise), rise);
}`;

/** What is left of the light that crosses the air up to space. */
export const clearShader = `${target}
const int STEPS = 64;
${placeShader}
${airShader}
${lineShader}
float sunInAir(float away, float height) { return 0.0; }

void main() {
  vec2 place = (gl_FragCoord.xy - 0.5) / (vec2(${CLEAR}) - 1.0);
  float longest = toHorizon(TOP);
  float horizon = place.y * longest;
  float height =
    horizon * horizon / (sqrt(EARTH_RADIUS * EARTH_RADIUS + horizon * horizon) + EARTH_RADIUS);
  float shortest = TOP - height;
  float distance = shortest + place.x * (horizon + longest - shortest);
  float rise = distance == 0.0 ? 1.0
    : clamp(
      (longest * longest - horizon * horizon - distance * distance)
        / (2.0 * (EARTH_RADIUS + height) * distance),
      -1.0, 1.0);
  color = vec4(
    airAlong(height, rise, 0.0, distance, STEPS, 1.0, 0.0, vec3(0.0, 0.0, 1.0)).clear, 1.0);
}`;

/**
 * Light scattered twice or more, as if it came from everywhere. Each time gives the same share of
 * the one before, so the sum is known.
 */
export const glowShader = `${target}
${placeShader}
${airShader}
${lineShader}
${aroundShader}
float sunInAir(float away, float height) { return 1.0; }

/** Share of the light that the ground sends back. */
const float GROUND = 0.3;

void main() {
  vec2 place = (gl_FragCoord.xy - 0.5) / (vec2(${GLOW}) - 1.0);
  float height = place.y * TOP;
  float sunRise = place.x * 2.0 - 1.0;
  vec3 sun = vec3(sqrt(1.0 - sunRise * sunRise), 0.0, sunRise);
  vec3 once = vec3(0.0);
  vec3 kept = vec3(0.0);
  const int STEPS = 20;
  for (int i = 0; i < SIDES * SIDES; i++) {
    float rise = 1.0 - 2.0 * shareOf(i);
    vec3 ray = rayTo(turnOf(i), rise);
    float toward = dot(ray, sun);
    float radius = EARTH_RADIUS + height;
    bool down = rise < horizonAt(height);
    float end = down
      ? -radius * rise
        - sqrt(max(radius * radius * rise * rise - height * (2.0 * EARTH_RADIUS + height), 0.0))
      : toTop(height, rise);
    float size = end / float(STEPS);
    vec3 clear = vec3(1.0);
    float before = height;
    for (int step = 0; step < STEPS; step++) {
      float middle = (float(step) + 0.5) * size;
      float at = heightAlong(height, rise, middle);
      float after = heightAlong(height, rise, middle + 0.5 * size);
      Medium medium = airBetween(before, after);
      before = after;
      vec3 through = exp(-medium.lost * size);
      vec3 gathered = clear * medium.scattered * (1.0 - through) / medium.lost;
      once += gathered * sunThrough(at, (radius * sunRise + middle * toward) / (EARTH_RADIUS + at))
        / (4.0 * PI);
      kept += gathered;
      clear *= through;
    }
    if (down) {
      float there = (radius * sunRise + end * toward) / EARTH_RADIUS;
      once += clear * sunThrough(0.0, there) * max(there, 0.0) * GROUND / PI;
    }
  }
  float count = float(SIDES * SIDES);
  color = vec4(once / count / (1.0 - kept / count), 1.0);
}`;

/** Light of the sky on flat ground, by altitude of the sun and height. The upper half adds the sun. */
export const skyLightShader = `${target}
${placeShader}
${airShader}
${lineShader}
${aroundShader}
float sunInAir(float away, float height) { return 1.0; }

void main() {
  const int STEPS = 16;
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  const int ROWS = ${SKY_LIGHT[1] / 2};
  float altitude = radians(
    ${float(LOWEST)} + float(pixel.x) / ${float(SKY_LIGHT[0] - 1)} * ${float(HIGHEST - LOWEST)});
  float height = float(pixel.y % ROWS) / float(ROWS - 1) * ${float(SUMMIT)};
  vec3 sun = vec3(cos(altitude), 0.0, sin(altitude));
  vec3 light = vec3(0.0);
  for (int i = 0; i < SIDES * SIDES; i++) {
    // Spread so that each direction gives the same share of the light of flat ground.
    float rise = sqrt(shareOf(i));
    vec3 ray = rayTo(turnOf(i), rise);
    light += airAlong(height, rise, 0.0, toTop(height, rise), STEPS, 1.0, dot(ray, sun), sun).light;
  }
  light *= PI / float(SIDES * SIDES);
  if (pixel.y >= ROWS) light += sunThrough(height, sun.z) * max(sun.z, 0.0);
  color = vec4(light, 1.0);
}`;

/** Where the eye is, and what the tables of a view cover. */
const eyeShader = `
${lineShader}
/** Turns a place of the screen, from -1 to 1, into a direction: east, south and up under the eye. */
uniform mat3 u_rays;
uniform vec2 u_eyePlace;
uniform float u_eyeHeight;
/** Height of the ground in the middle of the view. */
uniform float u_groundHeight;

/** Angles over the horizontal where the sky starts and ends. */
vec2 skyEnds(float height) {
  float low = -atan(toHorizon(height), EARTH_RADIUS);
  return vec2(low, height < TOP ? 0.5 * PI : -acos((EARTH_RADIUS + TOP) / (EARTH_RADIUS + height)));
}

/** How far the air counts beyond the horizon, in meters. */
const float BEYOND = 340000.0;

/** Distances between which the air counts along a line, from its entry in the air to the ground. */
vec2 airEnds(float height, float rise) {
  if (height < TOP) return vec2(0.0, toHorizon(max(height, 0.0)) + BEYOND);
  float radius = EARTH_RADIUS + height;
  float closest = -radius * rise;
  float inside = closest * closest - height * (2.0 * EARTH_RADIUS + height);
  float entry = closest - sqrt(max(inside + TOP * (2.0 * EARTH_RADIUS + TOP), 0.0));
  return vec2(entry, max(closest - sqrt(max(inside, 0.0)), entry + 1.0));
}`;

/** The sky by direction, seen from the eye in the lower half and from the ground in the upper one. */
export const skyShader = `${target}
${placeShader}
${airShader}
${eyeShader}
${sunShader}
float sunInAir(float away, float height) { return 1.0; }

void main() {
  const int STEPS = 32;
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  const int ROWS = ${SKY[1] / 2};
  float height = max(pixel.y < ROWS ? u_eyeHeight : u_groundHeight, 0.0);
  vec2 place = vec2(pixel.x, pixel.y % ROWS) / vec2(${SKY[0] - 1}, ROWS - 1);
  vec2 ends = skyEnds(height);
  float angle = mix(ends.x, ends.y, place.y * place.y);
  float facing = 1.0 - 2.0 * place.x * place.x;
  vec3 sun = sunAt(u_eyePlace);
  float flatPart = sqrt(max(1.0 - sun.z * sun.z, 0.0));
  float rise = sin(angle);
  float toward = cos(angle) * flatPart * facing + rise * sun.z;
  float radius = EARTH_RADIUS + height;
  float from = height < TOP ? 0.0 : airEnds(height, rise).x;
  float to = height < TOP ? toTop(height, rise) : -2.0 * radius * rise - from;
  color = vec4(airAlong(height, rise, from, to, STEPS, 1.0, toward, sun).light, 1.0);
}`;

/** Reads the sky of the view, and works out the air in front of a place. */
export const skyAndAirShader = `
${eyeShader}
uniform sampler2D u_sky;
/** Light of the sky and of the haze, 1 being that of the day. */
uniform float u_airShown;
float sunInAir(float away, float height) { return 1.0; }

/** Light of the sky in a direction, from the eye or from the ground. */
vec3 skySeen(vec3 ray, vec3 sun, bool fromEye) {
  vec2 ends = skyEnds(max(fromEye ? u_eyeHeight : u_groundHeight, 0.0));
  float up = sqrt(clamp((asin(clamp(ray.z, -1.0, 1.0)) - ends.x) / (ends.y - ends.x), 0.0, 1.0));
  vec2 sides = vec2(length(ray.xy), length(sun.xy));
  float facing = min(sides.x, sides.y) < 0.0001 ? 0.0
    : clamp(dot(ray.xy, sun.xy) / sides.x / sides.y, -1.0, 1.0);
  vec2 place = inTable(vec2(sqrt(0.5 - 0.5 * facing), up), vec2(${SKY[0]}, ${SKY[1] / 2}));
  // Beyond the air, there is nothing.
  float inside = ray.z > sin(ends.y) && ends.y < 0.0 ? 0.0 : 1.0;
  vec3 light = textureLod(u_sky, vec2(place.x, (place.y + (fromEye ? 0.0 : 1.0)) * 0.5), 0.0).rgb
    * u_sunOutside * PI;
  // Up in space, the moon has no air to light.
  return (light + MOONLIGHT * exp(-u_eyeHeight / THINNING.x)) * inside * u_airShown;
}

/**
 * The air between the eye and a place: the light that it adds, and the share of that of the place
 * that gets through.
 */
Air airBefore(vec3 point) {
  const int STEPS = 3;
  vec3 way = wayTo(point, u_eyePlace);
  float distance = max(length(way), 1.0);
  vec3 ray = way / distance;
  vec3 sun = sunAt(u_eyePlace);
  float eye = max(u_eyeHeight, 0.0);
  vec2 ends = airEnds(eye, ray.z);
  float to = clamp(distance, ends.x, ends.y);
  // The colors of a map are those seen from straight above, so only the rest of the way counts.
  float rise = ((EARTH_RADIUS + eye) * ray.z + to) / (EARTH_RADIUS + heightAlong(eye, ray.z, to));
  Air air = airAlong(eye, ray.z, ends.x, to, STEPS, 1.0 - min(abs(rise), 1.0), dot(ray, sun), sun);
  air.light *= u_sunOutside * PI * u_airShown;
  return air;
}`;
