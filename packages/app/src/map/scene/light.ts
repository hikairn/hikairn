import { airShader } from "./airShaders.ts";
import { ceilingShader, sunShader } from "./groundShaders.ts";

/** Reads the ground at a place, with the light it gets. */
export const lightShader = `
${airShader}
${sunShader}
${ceilingShader}

struct Ground {
  vec3 normal;
  /** Share of the sun, then of the sky, that gets there. */
  vec2 light;
  /** Share of the sun, then of the sky, that the ground in view sends back there. */
  vec2 sentBack;
  /** Water, height of the trees and glaciers. */
  vec3 cover;
  /** 1 for the leaves of a tree. */
  float leaves;
};

/** Share of the sun and of the sky, then slope of the ground, all worked out beforehand. */
vec4 lightIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 light = textureLod(u_lights, onLevel(place, level), 0.0);
    if (light.g > 0.015) return light;
  }
  return vec4(1.0, 1.0, 0.5, 0.5);
}

/** The ground at a place. The part after the comma blends a level with the next. */
Ground groundAt(vec2 place, float level) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  int second = min(first + 1, LEVELS - 1);
  vec4 light = mix(lightIn(place, first), lightIn(place, second), fract(wanted));
  vec3 cover = mix(coverIn(place, first), coverIn(place, second), fract(wanted));
  // Lakes are flat, whatever the measures say.
  vec2 tilt = (light.ba * 255.0 - 128.0) / 127.0 * (1.0 - smoothstep(0.3, 0.7, cover.r));
  return Ground(vec3(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.01))), light.rg, sentBackAt(place, first), cover, 0.0);
}

/** Shares of the sun and of the sky that the ground receives, with what the rest of the ground sends back. */
vec2 receivedBy(Ground ground, vec3 sun) {
  // Leaves let some light through, so their dark side starts further.
  float facing = max(dot(ground.normal, sun) + 0.2 * ground.leaves, 0.0) / (1.0 + 0.2 * ground.leaves);
  // The sky and the slopes in front are brighter on the side of the sun, which gives a shape to what is in the shade.
  vec3 brightest = normalize(vec3(sun.xy, 1.0));
  float open = ground.light.g * (1.0 + dot(ground.normal, brightest)) / (1.0 + brightest.z);
  return vec2(ground.light.r * facing, open) + ground.sentBack;
}

/** Light of these shares, 1 being open flat ground in the usual light. */
vec3 lightOf(vec2 received, float height, vec3 sun) { return sunLight(height, sun) * received.x + skyLight(height, sun) * received.y; }

vec3 lightOn(Ground ground, float height, vec3 sun) { return lightOf(receivedBy(ground, sun), height, sun); }`;
