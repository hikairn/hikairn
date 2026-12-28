import type { View } from "./view.ts";

/** Time for most of a change to show, in milliseconds. */
const PACE = 130;
/** The map stops drawing while it is still. A longer wait between two frames is such a pause, and counts as one slow frame. */
const LONGEST = 50;
/** After this time without any change, the picture is final. */
export const SETTLED = 900;

/**
 * Finer photos, new shadows or another map come in little by little. Each frame starts from the one before,
 * moved with the camera, and only what changed takes time: the rest stays as sharp as it is drawn.
 */
export const fadeShader = `
uniform sampler2D u_litBefore;
uniform highp sampler2D u_depthsBefore;
uniform mat4 u_toFlatBefore;
uniform mat4 u_toRoundBefore;
uniform float u_roundBefore;
uniform float u_metresBefore;
uniform vec2 u_moved;
uniform float u_originBefore;
/** Share of the frame before that stays. */
uniform float u_kept;

vec3 fadeIn(vec3 now, vec3 onScreen, Seen seen) {
  if (u_kept == 0.0) return now;
  // Only the difference between the two cameras counts, so that a still view stays exactly still.
  vec4 here = screenOf(seen.place, seen.height);
  vec4 screen = screenOf(seen.place + u_moved, seen.height, Projection(u_toFlatBefore, u_toRoundBefore, u_roundBefore, u_metresBefore, u_originBefore));
  vec3 before = onScreen + (screen.xyz / screen.w - here.xyz / here.w) * 0.5;
  if (screen.w <= 0.0 || any(lessThan(before.xy, vec2(0.0))) || any(greaterThan(before.xy, vec2(1.0)))) return now;
  // What was hidden behind a ridge has no past.
  float depth = min(textureLod(u_depthsBefore, before.xy, 0.0).r / u_depthRange, 1.0);
  if (abs(depth - min(before.z, 1.0)) > 0.12 * (1.0 - min(depth, before.z)) + 1e-4) return now;
  vec3 past = textureLod(u_litBefore, before.xy, 0.0).rgb;
  vec3 change = abs(past - now);
  float changed = smoothstep(0.015, 0.06, max(change.r, max(change.g, change.b)));
  return mix(now, past, u_kept * changed);
}`;

export const fadeUniforms = (now: View, before: View | null, elapsed: number) => ({
  u_kept: before ? Math.exp(-Math.min(elapsed, LONGEST) / PACE) : 0,
  ...(before && {
    u_toFlatBefore: before.uniforms.u_toFlat, u_toRoundBefore: before.uniforms.u_toRound, u_roundBefore: before.uniforms.u_round,
    u_metresBefore: before.uniforms.u_metres, u_originBefore: before.origin[1], u_moved: now.origin.map((place, i) => place - before.origin[i]),
  }),
});
