import { coverShader, groundShader, lightShader, projectShader, skyAndAirShader, toneShader } from "@rando/scene";

/** How far trails and their edges are gone, the centre of the view being at 1. */
export const GONE = 9;
export const EDGES_GONE = 4;
/** The same, after how far they start to fade. */
const FADES = `vec2(5.0, ${GONE.toFixed(1)})`;
const EDGE_FADES = `vec2(1.5, ${EDGES_GONE.toFixed(1)})`;

/** What is worked out for each point of a trail, once for each picture, for the ribbons on both its sides. Each takes four numbers. */
export const POINT_VALUES = ["p_screen", "p_light", "p_added", "p_clear"];

/** Finds each point on the relief exactly as the map shows it, with its light and the air in front of it. */
export const pointShader = `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, distance along the line, and line. */
in vec4 a_point;

uniform vec3 u_tile;
uniform bool u_realistic;
/** Distance from the eye to the centre of the view, in pixels. */
uniform float u_eyeReach;

out vec4 p_screen;
/** Light on the trail, then how much it comes forward, or -1 where there is nothing to show. */
out vec4 p_light;
/** Light and share left of it once through the air. */
out vec4 p_added;
out vec4 p_clear;

${groundShader}
${coverShader}
${lightShader}
${projectShader}
${skyAndAirShader}

/** Shares of the shade and of the haze that trails take. With all of it, their colours could not be told apart. */
const float SHADE = 0.6;
const float VEIL = 0.4;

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
  p_light = vec4(1.0, 1.0, 1.0, -1.0);
  p_added = vec4(0.0);
  p_clear = vec4(1.0);
  vec2 place = u_tile.xy + a_point.xy * u_tile.z;
  // The height hardly changes the distance. Reading the ground is what takes time, so it is left out for all that is too far to be seen.
  p_screen = screenOf(place, u_groundHeight);
  if (p_screen.w / u_eyeReach > ${FADES}.y * 1.15) return;
  float scale = u_reach * u_metres / u_eyeReach;
  float height;
  if (!findHeight(place, int(levelFrom(max(p_screen.w * scale, 1.0))), height)) return;
  p_screen = screenOf(place, height);
  float distance = max(p_screen.w * scale, 1.0);
  Ground ground = groundAt(place, 1.0);
  p_light = vec4(mix(vec3(1.0), lightOn(ground, height, sunAt(place)), SHADE), forward(place, height, distance, ground.normal));
  if (!u_realistic) return;
  vec2 screen = clamp(p_screen.xy / p_screen.w * 0.5 + 0.5, 0.0, 1.0);
  p_added.rgb = throughAir(vec3(0.0), screen, distance);
  p_clear.rgb = mix(vec3(1.0), throughAir(vec3(1.0), screen, distance) - p_added.rgb, VEIL);
  p_added *= VEIL;
}`;

/** Points only fill a buffer. */
export const nothingShader = `#version 300 es
void main() {}`;

/** Draws each segment as a ribbon of constant width on the screen. */
export const vertexShader = `#version 300 es
precision highp float;
precision highp int;

/** Position in the tile, distance along the line, and line. */
in vec4 a_from;
in vec4 a_to;
/** Lines of the points before and after. */
in float a_lineBefore;
in float a_lineAfter;
in float a_levels;
/** What was worked out for the points. */
in vec4 a_screenBefore;
in vec4 a_screenFrom;
in vec4 a_screenTo;
in vec4 a_screenAfter;
in vec4 a_lightFrom;
in vec4 a_lightTo;
in vec4 a_addedFrom;
in vec4 a_addedTo;
in vec4 a_clearFrom;
in vec4 a_clearTo;

uniform vec2 u_viewport;
uniform float u_width;
/** Part of the depth in the matrix that does not grow with distance. */
uniform float u_depth;
uniform int u_shift;
uniform vec2 u_limits;
uniform bool u_edge;
uniform float u_minor;
uniform float u_shown;
uniform float u_eyeReach;
uniform vec3 u_ramp[7];

out vec2 v_place;
out float v_distance;
out vec3 v_across;
out vec3 v_along;
out vec3 v_light;
out vec3 v_added;
out vec3 v_clear;
flat out vec4 v_colour;
flat out float v_dashed;

vec2 toScreen(vec4 point) { return point.xy / point.w * 0.5 * u_viewport; }

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  int levels = int(a_levels);
  float presence = u_shown * ((levels & 4096) != 0 ? u_minor : 1.0);
  if (a_from.w != a_to.w || presence == 0.0 || a_lightFrom.a < 0.0 || a_lightTo.a < 0.0) return;
  float closest = u_eyeReach * 0.02;
  if (max(a_screenFrom.w, a_screenTo.w) < closest) return;

  // Cut what passes behind the camera.
  float start = a_screenFrom.w < closest ? (closest - a_screenFrom.w) / (a_screenTo.w - a_screenFrom.w) : 0.0;
  float stop = a_screenTo.w < closest ? (closest - a_screenFrom.w) / (a_screenTo.w - a_screenFrom.w) : 1.0;
  vec4 first = mix(a_screenFrom, a_screenTo, start);
  vec4 last = mix(a_screenFrom, a_screenTo, stop);

  bool atEnd = gl_VertexID > 1;
  float side = gl_VertexID % 2 == 0 ? -1.0 : 1.0;
  vec2 along = toScreen(last) - toScreen(first);
  float size = length(along);
  along = size > 0.001 ? along / size : vec2(1.0, 0.0);
  vec2 normal = vec2(-along.y, along.x);

  // Both segments of a gentle bend share its corner, so that nothing overlaps.
  bool shared = false;
  vec4 neighbour = atEnd ? a_screenAfter : a_screenBefore;
  if ((atEnd ? a_lineAfter : a_lineBefore) == a_from.w && start == 0.0 && stop == 1.0 && neighbour.w > closest) {
    vec2 step = atEnd ? toScreen(neighbour) - toScreen(last) : toScreen(first) - toScreen(neighbour);
    if (length(step) > 0.001) {
      vec2 bisector = along + normalize(step);
      float cosine = length(bisector) * 0.5;
      shared = cosine > 0.6;
      if (shared) normal = vec2(-bisector.y, bisector.x) / (2.0 * cosine * cosine);
    }
  }

  bool road = (levels & 2048) != 0;
  bool unknown = !road && ((levels >> u_shift) & 7) == 0;
  vec4 position = atEnd ? last : first;
  float away = position.w / u_eyeReach;
  float width = u_width * clamp(pow(away, -0.7), 0.3, 1.25) * (road || unknown ? 0.7 : 1.0) * mix(0.5, 1.0, presence);
  float reached = width * 0.5 + 1.0;
  // The other ends are round.
  float beyond = shared ? 0.0 : reached;
  vec2 offset = normal * side * reached + along * (atEnd ? beyond : -beyond);
  position.xy += offset * 2.0 / u_viewport * position.w;

  float share = atEnd ? stop : start;
  v_place = mix(a_from.xy, a_to.xy, share);
  v_distance = mix(a_from.z, a_to.z, share);
  v_across = vec3(side * reached, width * 0.5, 1.0) * position.w;
  v_along = vec3(atEnd ? size + beyond : -beyond, size, 1.0) * position.w;
  vec4 light = mix(a_lightFrom, a_lightTo, share);
  v_light = light.rgb;
  v_added = mix(a_addedFrom, a_addedTo, share).rgb;
  v_clear = mix(a_clearFrom, a_clearTo, share).rgb;
  gl_Position = position;
  gl_Position.z += u_depth * (1.0 / (1.0 - light.a) - 1.0);

  int grade = levels & 7;
  int exposure = (levels >> 3) & 7;
  bool allowed = float(grade) <= u_limits.x && float(exposure - 1) <= u_limits.y;
  vec2 fades = u_edge ? ${EDGE_FADES} : ${FADES};
  float opacity = presence * (1.0 - smoothstep(fades.x, fades.y, away));
  vec3 own = road ? vec3(0.93, 0.92, 0.89) : u_ramp[(levels >> u_shift) & 7];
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
