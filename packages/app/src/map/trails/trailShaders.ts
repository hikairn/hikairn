import { CLOSED, COLORS } from "../../colors.ts";
import { BAND_BIT, LEVEL_BITS } from "../../data/lines.ts";
import {
  groundShader,
  lightShader,
  projectShader,
  skyAndAirShader,
  surfaceShader,
  toneShader,
} from "@hikairn/engine/scene";

/**
 * What is known of the ground at each point of a trail, with how many numbers. It only changes with
 * the ground.
 */
export const POINT_VALUES = { p_ground: 4, p_received: 2 };

/** Finds the ground at each point. */
export const pointShader = `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, and line. */
in vec3 a_point;

uniform vec3 u_tile;
/** Column, row and zoom of the tile. */
uniform ivec3 u_place;

/** Height, then normal. */
out vec4 p_ground;
/** Shares of the sun and of the sky, or -1 where the ground is not known. */
out vec2 p_received;

${groundShader}
${surfaceShader}
${lightShader}

void main() {
  vec2 place = u_tile.xy + a_point.xy * u_tile.z;
  float height;
  p_ground = vec4(0.0, 0.0, 0.0, 1.0);
  p_received = vec2(-1.0);
  int level = 0;
  if (findHeight(place, level, height) == LEVELS) return;
  height = drawnHeight(place, u_place, a_point.xy, level);
  p_ground = vec4(height, normalAt(place, max(level, 1)));
  p_received = receivedFrom(place, sunAt(place));
}`;

/** Points only fill a buffer. */
export const nothingShader = `#version 300 es
void main() {}`;

/** What a segment knows of the ground at its points, and how it goes with the light there. */
const onRelief = `
/** Heights and normals of the ground there, then what it receives. */
in vec4 a_groundBefore;
in vec4 a_groundFrom;
in vec4 a_groundTo;
in vec4 a_groundAfter;
in vec2 a_receivedFrom;
in vec2 a_receivedTo;
/** Part of the depth in the matrix that does not grow with distance. */
uniform float u_depth;
out vec3 v_light;
out vec3 v_added;
out vec3 v_clear;
${groundShader}
${lightShader}
${projectShader}
${skyAndAirShader}

/**
 * Shares of the shade and of the haze that trails take. With all of it, their colors could not be
 * told apart.
 */
const float SHADE = 0.6;
const float VEIL = 0.4;

/**
 * Share of the way to the eye by which a trail comes forward, so that the ground under it does not
 * hide it. It lies on the ground at its points, but not between them nor on its sides, and the
 * lower a slope is seen, the more ground such an error hides. Behind a ridge, a trail stays hidden.
 */
float forward(vec2 place, float height, float distance, vec3 normal, float width) {
  vec3 ray = normalize(vec3((place - u_eyePlace) * metersAt(place), height - u_eyeHeight));
  float facing = -dot(ray, normal);
  float error =
    pixelMeters(place, 0) * exp2(floor(levelFrom(distance))) + 0.5 * width * distance / u_eyeReach;
  float hidden = error * normal.z / max(facing, 0.05) * smoothstep(-0.05, 0.02, facing);
  return clamp(hidden / distance, 0.01, 0.3);
}

vec4 onScreen(vec2 place, float height) { return screenOf(pointAt(place, height)); }

/** Lights a point, and brings it forward. */
void settle(vec2 place, float share, float away, float width) {
  float distance = max(away * u_reach * u_meters, 1.0);
  vec4 ground = mix(a_groundFrom, a_groundTo, share);
  v_light = mix(vec3(1.0),
    lightOf(mix(a_receivedFrom, a_receivedTo, share), ground.x, sunAt(place)), SHADE);
  Air air = airBefore(pointAt(place, ground.x));
  v_clear = mix(vec3(1.0), air.clear, VEIL);
  v_added = air.light * VEIL;
  gl_Position.z +=
    u_depth * (1.0 / (1.0 - forward(place, ground.x, distance, normalize(ground.yzw), width))
      - 1.0);
}`;

/** The same on the flat map, where everything is at the same height and in the same light. */
const onFlat = `
const vec4 a_groundBefore = vec4(0.0), a_groundFrom = vec4(0.0), a_groundTo = vec4(0.0),
  a_groundAfter = vec4(0.0);
const vec2 a_receivedFrom = vec2(1.0), a_receivedTo = vec2(1.0);
uniform mat4 u_toScreen;
vec4 onScreen(vec2 place, float height) { return u_toScreen * vec4(place, 0.0, 1.0); }
void settle(vec2 place, float share, float away, float width) {}`;

/** Draws each segment as a ribbon of constant width on the screen. */
export const vertexShader = (flat: boolean) => `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, and line. */
in vec3 a_before;
in vec3 a_from;
in vec3 a_to;
in vec3 a_after;
in float a_levels;

uniform vec3 u_tile;

/** Distance from the eye to the center of the view, in pixels. */
uniform float u_eyeReach;
uniform vec2 u_viewport;
uniform float u_width;
uniform int u_shift;
uniform bool u_edge;
uniform bool u_glow;
/** Distances where trails start to fade, then are gone, the center of the view being at 1. */
uniform vec2 u_fades;
uniform float u_opacity;
/** Colors of the levels, whose opacity is 0 for those that are hidden. */
uniform vec4 u_ramp[${COLORS.length}];
uniform vec3 u_ink;

out vec2 v_place;
out vec3 v_across;
out vec3 v_along;
flat out vec4 v_color;
${flat ? onFlat : onRelief}

/** Closest that a trail is drawn, the center of the view being at 1. */
const float CLOSEST = 0.02;
/**
 * How fast trails get thinner with the distance, then their thinnest and their widest, compared to
 * the center of the view.
 */
const float THINNING_POWER = -0.7;
const vec2 THINNEST_WIDEST = vec2(0.3, 1.25);
/** Width of those without a rating, compared to the others. */
const float UNKNOWN_WIDTH = 0.7;
/** Least cosine of half a bend for its two segments to share a corner. */
const float GENTLE = 0.6;
/** Shade and opacity of the edge. */
const vec2 EDGE_LOOK = vec2(0.35, 0.4);
/** The same for closed ways, as a dark one would not show around them. */
const vec2 CLOSED_LOOK = vec2(1.0, 0.9);
/** What the levels hold for them, which are shifted by one. */
const int CLOSED = ${CLOSED + 1};

vec2 placeOf(vec3 point) { return u_tile.xy + point.xy * u_tile.z; }
vec4 seenAt(vec3 point, vec4 ground) { return onScreen(placeOf(point), ground.x); }
vec2 toScreen(vec4 point) { return point.xy / point.w * 0.5 * u_viewport; }

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  int levels = int(a_levels);
  bool band = (levels & ${BAND_BIT}) != 0;
  int level = (levels >> u_shift) & ${LEVEL_BITS};
  if (!band && u_ramp[level].a == 0.0) return;
  if (a_from.z != a_to.z || min(a_receivedFrom.x, a_receivedTo.x) < 0.0) return;
  vec4 from = seenAt(a_from, a_groundFrom);
  vec4 to = seenAt(a_to, a_groundTo);
  float closest = u_eyeReach * CLOSEST;
  if (max(from.w, to.w) < closest || min(from.w, to.w) > u_fades.y * u_eyeReach) return;

  // Cut what passes behind the camera.
  float start = from.w < closest ? (closest - from.w) / (to.w - from.w) : 0.0;
  float stop = to.w < closest ? (closest - from.w) / (to.w - from.w) : 1.0;
  vec4 first = mix(from, to, start);
  vec4 last = mix(from, to, stop);

  bool atEnd = gl_VertexID > 1;
  float side = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
  vec2 along = toScreen(last) - toScreen(first);
  float size = length(along);
  along = size > 0.001 ? along / size : vec2(1.0, 0.0);
  vec2 normal = vec2(-along.y, along.x);

  // Both segments of a gentle bend share its corner, so that nothing overlaps. Glows may overlap,
  // and round ends join them better.
  bool shared = false;
  vec3 beside = atEnd ? a_after : a_before;
  vec4 neighbor = seenAt(beside, atEnd ? a_groundAfter : a_groundBefore);
  if (!u_glow && beside.z == a_from.z && start == 0.0 && stop == 1.0 && neighbor.w > closest) {
    vec2 step = atEnd ? toScreen(neighbor) - toScreen(last) : toScreen(first) - toScreen(neighbor);
    if (length(step) > 0.001) {
      vec2 bisector = along + normalize(step);
      float cosine = length(bisector) * 0.5;
      shared = cosine > GENTLE;
      if (shared) normal = vec2(-bisector.y, bisector.x) / (2.0 * cosine * cosine);
    }
  }

  vec4 position = atEnd ? last : first;
  float away = position.w / u_eyeReach;
  float known = band || level > 0 ? 1.0 : 0.0;
  float width =
    u_width * clamp(pow(away, THINNING_POWER), THINNEST_WIDEST.x, THINNEST_WIDEST.y)
      * mix(UNKNOWN_WIDTH, 1.0, known);
  float reached = width * 0.5 + 1.0;
  // The other ends are round.
  float beyond = shared ? 0.0 : reached;
  vec2 offset = normal * side * reached + along * (atEnd ? beyond : -beyond);
  position.xy += offset * 2.0 / u_viewport * position.w;

  float share = atEnd ? stop : start;
  v_place = mix(a_from.xy, a_to.xy, share);
  v_across = vec3(side * reached, width * 0.5, 1.0) * position.w;
  v_along = vec3(atEnd ? size + beyond : -beyond, size, 1.0) * position.w;
  gl_Position = position;
  settle(placeOf(mix(a_from, a_to, share)), share, away, width);

  float opacity = u_opacity * (1.0 - smoothstep(u_fades.x, u_fades.y, away));
  vec3 own = band ? u_ink : u_ramp[level].rgb;
  // The edge is a darker shade of the trail. From afar it would only blur the map.
  bool closed = !band && level == CLOSED;
  vec4 edge = closed ? vec4(vec3(CLOSED_LOOK.x), CLOSED_LOOK.y)
    : vec4(own * EDGE_LOOK.x, EDGE_LOOK.y);
  v_color = u_edge ? vec4(edge.rgb, edge.a * known * opacity) : vec4(own, opacity);
}`;

const inTheScene = `
in vec3 v_light;
in vec3 v_added;
in vec3 v_clear;
${toneShader}
/**
 * In the light and the air of the ground. The exposure is taken back, for the colors to stay those
 * of the legend.
 */
vec3 seen(vec3 color) {
  return colorsOf(lightIn(color) / u_exposed * v_light * v_clear + v_added);
}`;

const asInTheLegend = `
vec3 seen(vec3 color) { return color; }`;

/** Lays a color over the screen, whose opacity then holds how strongly. */
export const glowShader = `#version 300 es
precision highp float;
uniform vec3 u_ink;
out vec4 color;
void main() { color = vec4(u_ink, 1.0); }`;

export const fragmentShader = (flat: boolean) => `#version 300 es
precision highp float;

in vec2 v_place;
in vec3 v_across;
in vec3 v_along;
flat in vec4 v_color;

uniform vec4 u_clip;
/** Whether it fades from its middle to its sides. Otherwise only its last pixel fades. */
uniform bool u_glow;

out vec4 color;
${flat ? asInTheLegend : inTheScene}

void main() {
  if (any(lessThan(v_place, u_clip.xy)) || any(greaterThan(v_place, u_clip.zw))) discard;
  vec2 across = v_across.xy / v_across.z;
  vec2 along = v_along.xy / v_along.z;
  float outside = length(vec2(across.x, max(max(-along.x, along.x - along.y), 0.0)));
  float opacity =
    v_color.a * smoothstep(0.0, u_glow ? across.y + 0.5 : 1.0, across.y + 0.5 - outside);
  color = vec4(u_glow ? vec3(0.0) : seen(v_color.rgb), 1.0) * opacity;
}`;
