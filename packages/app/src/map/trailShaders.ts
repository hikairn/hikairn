import { groundShader, lightShader, projectShader, skyAndAirShader, toneShader } from "@rando/scene";

/** How far trails and their edges are gone, the centre of the view being at 1. */
export const GONE = 9;
export const EDGES_GONE = 4;
/** The same, after how far they start to fade. */
const FADES = `vec2(5.0, ${GONE.toFixed(1)})`;
const EDGE_FADES = `vec2(1.5, ${EDGES_GONE.toFixed(1)})`;

/** What is known of the ground at each point of a trail, with how many numbers. It only changes with the ground. */
export const POINT_VALUES = { p_ground: 4, p_received: 2 };

/** Finds the ground at each point. */
export const pointShader = `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, distance along the line, and line. */
in vec4 a_point;

uniform vec3 u_tile;
uniform int u_ownLevel;

/** Height, then normal. */
out vec4 p_ground;
/** Shares of the sun and of the sky, or -1 where the ground is not known. */
out vec2 p_received;

${groundShader}
${lightShader}

void main() {
  vec2 place = u_tile.xy + a_point.xy * u_tile.z;
  float height;
  p_ground = vec4(0.0, 0.0, 0.0, 1.0);
  p_received = vec2(-1.0);
  if (!findHeight(place, u_ownLevel, height)) return;
  Ground ground = groundAt(place, float(max(u_ownLevel, 1)));
  p_ground = vec4(height, ground.normal);
  p_received = receivedBy(ground, sunAt(place));
}`;

/** Points only fill a buffer. */
export const nothingShader = `#version 300 es
void main() {}`;

/** Draws each segment as a ribbon of constant width on the screen. */
export const vertexShader = `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, distance along the line, and line. */
in vec4 a_before;
in vec4 a_from;
in vec4 a_to;
in vec4 a_after;
in float a_levels;
/** Heights and normals of the ground there, then what it receives. */
in vec4 a_groundBefore;
in vec4 a_groundFrom;
in vec4 a_groundTo;
in vec4 a_groundAfter;
in vec2 a_receivedFrom;
in vec2 a_receivedTo;

uniform vec3 u_tile;

uniform vec2 u_viewport;
uniform float u_width;
/** Part of the depth in the matrix that does not grow with distance. */
uniform float u_depth;
uniform int u_shift;
/** Easiest and hardest grades that are wanted, then exposures. */
uniform vec4 u_wanted;
uniform bool u_edge;
uniform float u_minor;
uniform float u_shown;
/** Distance from the eye to the centre of the view, in pixels. */
uniform float u_eyeReach;
uniform vec3 u_ramp[7];
uniform vec3 u_ink;

out vec2 v_place;
out float v_distance;
out vec3 v_across;
out vec3 v_along;
out vec3 v_light;
out vec3 v_added;
out vec3 v_clear;
flat out vec4 v_colour;
flat out float v_dashed;

${groundShader}
${lightShader}
${projectShader}
${skyAndAirShader}

/** Shares of the shade and of the haze that trails take. With all of it, their colours could not be told apart. */
const float SHADE = 0.6;
const float VEIL = 0.4;

vec2 placeOf(vec4 point) { return u_tile.xy + point.xy * u_tile.z; }
vec2 toScreen(vec4 point) { return point.xy / point.w * 0.5 * u_viewport; }

/**
 * Share of the way to the eye by which a trail comes forward, so that the ground under it does not hide it. Its height is known within
 * a pixel of the relief, and the lower a slope is seen, the more ground such an error hides. Behind a ridge, a trail stays hidden.
 */
float forward(vec2 place, float height, float distance, vec3 normal) {
  vec3 ray = normalize(vec3((place - u_eyePlace) * metresAt(place), height - u_eyeHeight));
  float facing = -dot(ray, normal);
  float error = pixelMetres(place, 0) * exp2(floor(levelFrom(distance)));
  float hidden = error * normal.z / max(facing, 0.05) * smoothstep(-0.05, 0.02, facing);
  return clamp(hidden / distance, 0.01, 0.3);
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  int levels = int(a_levels);
  float presence = u_shown * ((levels & 4096) != 0 ? u_minor : 1.0);
  if (a_from.w != a_to.w || presence == 0.0 || min(a_receivedFrom.x, a_receivedTo.x) < 0.0) return;
  vec4 from = screenOf(placeOf(a_from), a_groundFrom.x);
  vec4 to = screenOf(placeOf(a_to), a_groundTo.x);
  vec2 fades = u_edge ? ${EDGE_FADES} : ${FADES};
  float closest = u_eyeReach * 0.02;
  if (max(from.w, to.w) < closest || min(from.w, to.w) > fades.y * u_eyeReach) return;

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

  // Both segments of a gentle bend share its corner, so that nothing overlaps.
  bool shared = false;
  vec4 beside = atEnd ? a_after : a_before;
  vec4 neighbour = screenOf(placeOf(beside), (atEnd ? a_groundAfter : a_groundBefore).x);
  if (beside.w == a_from.w && start == 0.0 && stop == 1.0 && neighbour.w > closest) {
    vec2 step = atEnd ? toScreen(neighbour) - toScreen(last) : toScreen(first) - toScreen(neighbour);
    if (length(step) > 0.001) {
      vec2 bisector = along + normalize(step);
      float cosine = length(bisector) * 0.5;
      shared = cosine > 0.6;
      if (shared) normal = vec2(-bisector.y, bisector.x) / (2.0 * cosine * cosine);
    }
  }

  bool road = (levels & 2048) != 0;
  bool band = (levels & 8192) != 0;
  bool unknown = !road && !band && ((levels >> u_shift) & 7) == 0;
  vec4 position = atEnd ? last : first;
  float away = position.w / u_eyeReach;
  float width = u_width * clamp(pow(away, -0.7), 0.3, 1.25) * (road || unknown ? 0.7 : 1.0) * mix(0.5, 1.0, presence);
  float reached = width * 0.5 + 1.0;
  // The other ends are round.
  float beyond = shared ? 0.0 : reached;
  vec2 offset = normal * side * reached + along * (atEnd ? beyond : -beyond);
  position.xy += offset * 2.0 / u_viewport * position.w;

  float share = atEnd ? stop : start;
  vec4 middle = atEnd ? last : first;
  v_place = mix(a_from.xy, a_to.xy, share);
  v_distance = mix(a_from.z, a_to.z, share);
  v_across = vec3(side * reached, width * 0.5, 1.0) * position.w;
  v_along = vec3(atEnd ? size + beyond : -beyond, size, 1.0) * position.w;
  vec2 place = placeOf(mix(a_from, a_to, share));
  vec4 ground = mix(a_groundFrom, a_groundTo, share);
  float distance = max(away * u_reach * u_metres, 1.0);
  v_light = mix(vec3(1.0), lightOf(mix(a_receivedFrom, a_receivedTo, share), ground.x, sunAt(place)), SHADE);
  vec2 screen = clamp(middle.xy / middle.w * 0.5 + 0.5, 0.0, 1.0);
  vec3 added = throughAir(vec3(0.0), screen, distance);
  v_clear = mix(vec3(1.0), throughAir(vec3(1.0), screen, distance) - added, VEIL);
  v_added = added * VEIL;
  gl_Position = position;
  gl_Position.z += u_depth * (1.0 / (1.0 - forward(place, ground.x, distance, normalize(ground.yzw))) - 1.0);

  int grade = levels & 7;
  int exposure = (levels >> 3) & 7;
  // What is not known stays.
  bool allowed = (grade == 0 || clamp(float(grade), u_wanted.x, u_wanted.y) == float(grade)) && (exposure == 0 || clamp(float(exposure - 1), u_wanted.z, u_wanted.w) == float(exposure - 1));
  float opacity = presence * (1.0 - smoothstep(fades.x, fades.y, away));
  vec3 own = band ? u_ink : road ? vec3(0.93, 0.92, 0.89) : u_ramp[(levels >> u_shift) & 7];
  // The edge is a darker shade of the trail. From afar it would only blur the map.
  v_colour = u_edge ? vec4(own * 0.35, (allowed && !unknown ? 0.55 : 0.0) * opacity) : vec4(own, opacity * (allowed ? 1.0 : 0.35) * (road ? 0.85 : 1.0));
  bool unsure = (u_shift == 0 && (levels & 512) != 0) || (u_shift == 3 && exposure > 0 && (levels & 1024) != 0);
  v_dashed = !u_edge && unsure ? 1.0 : 0.0;
}`;

export const fragmentShader = `#version 300 es
precision highp float;

in vec2 v_place;
in float v_distance;
in vec3 v_across;
in vec3 v_along;
in vec3 v_light;
in vec3 v_added;
in vec3 v_clear;
flat in vec4 v_colour;
flat in float v_dashed;

uniform vec4 u_clip;
uniform float u_dash;

out vec4 colour;
${toneShader}

void main() {
  if (any(lessThan(v_place, u_clip.xy)) || any(greaterThan(v_place, u_clip.zw))) discard;
  vec2 across = v_across.xy / v_across.z;
  vec2 along = v_along.xy / v_along.z;
  float outside = length(vec2(across.x, max(max(-along.x, along.x - along.y), 0.0)));
  float opacity = v_colour.a * clamp(across.y + 0.5 - outside, 0.0, 1.0);

  float position = v_distance / u_dash;
  float blur = fwidth(position);
  if (v_dashed > 0.5) {
    float dash = smoothstep(-blur, blur, 0.3 - abs(fract(position) - 0.5));
    // Dashes too small to be seen blend into a lighter line.
    opacity *= mix(mix(0.25, 1.0, dash), 0.7, smoothstep(0.2, 0.5, blur));
  }
  // In the light and the air of the ground. The exposure is taken back, for the colours to stay those of the legend.
  colour = vec4(coloursOf(pow(v_colour.rgb, vec3(2.2)) / exposed() * v_light * v_clear + v_added), 1.0) * opacity;
}`;
