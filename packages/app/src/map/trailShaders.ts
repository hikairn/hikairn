import { coverShader, groundShader } from "./scene/groundShaders.ts";
import { lightShader } from "./scene/light.ts";
import { projectShader } from "./scene/view.ts";

/** Draws each segment as a ribbon of constant width on the screen, laid on the relief exactly as the map shows it. */
export const vertexShader = `#version 300 es
precision highp float;
precision highp int;

// Position in the tile, distance along the line, and line.
in vec4 a_before;
in vec4 a_from;
in vec4 a_to;
in vec4 a_after;
in float a_levels;

uniform vec3 u_tile;
uniform vec2 u_viewport;
uniform float u_width;
uniform float u_pull;
uniform int u_shift;
uniform vec2 u_limits;
uniform bool u_edge;
uniform float u_minor;
uniform float u_shown;
uniform float u_centreHeight;
/** Distance from the eye to the centre of the view, in pixels. */
uniform float u_eyeReach;
uniform vec3 u_ramp[7];

out vec2 v_place;
out float v_distance;
out vec3 v_across;
out vec3 v_along;
out vec3 v_light;
flat out vec4 v_colour;
flat out float v_dashed;

${groundShader}
${coverShader}
${lightShader}
${projectShader}

/** Whether the ground is known under a point, and where it is on the screen. */
bool project(vec2 point, out vec4 screen) {
  vec2 place = u_tile.xy + point * u_tile.z;
  // The level only needs a rough distance, which hardly depends on the height.
  float distance = screenOf(place, u_centreHeight).w / u_eyeReach * u_reach * u_metres;
  float height;
  bool known = findHeight(place, int(levelFrom(max(distance, 1.0))), height);
  screen = screenOf(place, height);
  return known;
}

vec2 toScreen(vec4 point) { return point.xy / point.w * 0.5 * u_viewport; }

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a_from.w != a_to.w) return;
  vec4 from;
  vec4 to;
  if (!project(a_from.xy, from) || !project(a_to.xy, to)) return;
  float closest = u_eyeReach * 0.02;
  if (max(from.w, to.w) < closest) return;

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
  vec4 next = atEnd ? a_after : a_before;
  if (next.w == a_from.w && start == 0.0 && stop == 1.0) {
    vec4 neighbour;
    bool known = project(next.xy, neighbour);
    vec2 step = atEnd ? toScreen(neighbour) - toScreen(last) : toScreen(first) - toScreen(neighbour);
    if (known && neighbour.w > closest && length(step) > 0.001) {
      vec2 bisector = along + normalize(step);
      float cosine = length(bisector) * 0.5;
      shared = cosine > 0.6;
      if (shared) normal = vec2(-bisector.y, bisector.x) / (2.0 * cosine * cosine);
    }
  }

  int levels = int(a_levels);
  bool road = (levels & 2048) != 0;
  float presence = u_shown * ((levels & 4096) != 0 ? u_minor : 1.0);
  if (presence == 0.0) return;
  bool unknown = !road && ((levels >> u_shift) & 7) == 0;
  vec4 position = atEnd ? last : first;
  float away = position.w / u_eyeReach;
  float width = u_width * clamp(pow(away, -0.7), 0.3, 1.25) * (road || unknown ? 0.7 : 1.0) * mix(0.5, 1.0, presence);
  float reached = width * 0.5 + 1.0;
  // The other ends are round.
  float beyond = shared ? 0.0 : reached;
  vec2 offset = normal * side * reached + along * (atEnd ? beyond : -beyond);
  position.xy += offset * 2.0 / u_viewport * position.w;
  position.z += u_pull;
  gl_Position = position;

  float share = atEnd ? stop : start;
  v_place = mix(a_from.xy, a_to.xy, share);
  v_distance = mix(a_from.z, a_to.z, share);
  v_across = vec3(side * reached, width * 0.5, 1.0) * position.w;
  v_along = vec3(atEnd ? size + beyond : -beyond, size, 1.0) * position.w;
  vec2 place = u_tile.xy + v_place * u_tile.z;
  v_light = pow(lightOn(groundAt(place, 1.0), groundHeight(place, 1), sunAt(place)), vec3(1.0 / 2.2));

  int grade = levels & 7;
  int exposure = (levels >> 3) & 7;
  bool allowed = float(grade) <= u_limits.x && float(exposure - 1) <= u_limits.y;
  float opacity = presence * (allowed ? 1.0 : 0.35) * (1.0 - smoothstep(5.0, 9.0, away));
  vec3 own = road ? vec3(0.93, 0.92, 0.89) : u_ramp[(levels >> u_shift) & 7];
  // The edge is a darker shade of the trail. From afar it would only blur the map.
  v_colour = u_edge ? vec4(own * 0.35, (allowed && !unknown ? 0.55 : 0.0) * presence * (1.0 - smoothstep(1.5, 4.0, away))) : vec4(own, road ? opacity * 0.85 : opacity);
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
flat in vec4 v_colour;
flat in float v_dashed;

uniform vec4 u_clip;
uniform float u_dash;

out vec4 colour;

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
  // In the same light as the ground, though less, to stay readable.
  colour = vec4(v_colour.rgb * mix(vec3(1.0), v_light, 0.5), 1.0) * opacity;
}`;
