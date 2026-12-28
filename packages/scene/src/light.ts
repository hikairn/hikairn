import { airShader } from "./airShaders.ts";
import { ceilingShader, sunShader, workedOutShader } from "./groundShaders.ts";

/** Reads the ground at a place, with the light it gets. */
export const lightShader = `
${airShader}
${sunShader}
${ceilingShader}
${workedOutShader}

struct Ground {
  vec3 normal;
  /** Share of the sun, then of the sky, that gets there. */
  vec2 light;
  Around around;
  /** Water and height of the trees. */
  vec2 cover;
  /** 1 for the leaves of a tree. */
  float leaves;
};

/** Gives some ground the slope and the light of a place. The part after the comma blends a level with the next. */
Ground slopeAt(Ground ground, vec2 place, float level) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  vec4 light = mix(lightIn(place, first), lightIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
  // Lakes are flat, whatever the measures say.
  vec2 tilt = tiltOf(light) * (1.0 - smoothstep(0.3, 0.7, ground.cover.r));
  ground.normal = vec3(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.01)));
  ground.light = light.rg;
  return ground;
}

/** What covers the ground at a place. */
vec2 coverAt(vec2 place, float level) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  return mix(coverIn(place, first), coverIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
}

/** The ground at a place. What covers it changes at once, where slopes change little by little, so it is read one level finer. */
Ground groundAt(vec2 place, float level) {
  return slopeAt(Ground(vec3(0.0), vec2(0.0), aroundAt(place, int(clamp(level, 0.0, float(LEVELS - 1)))), coverAt(place, level - 1.0), 0.0), place, level);
}

/**
 * Shares of the sun and of the sky that the ground receives, with what the rest of the ground sends back. In the shade, each side of a rock
 * gets what is in front of it: the open sky, or a slope in the sun.
 */
vec2 receivedBy(Ground ground, vec3 sun) {
  // Leaves let some light through, so their dark side starts further.
  float facing = max(dot(ground.normal, sun) + 0.2 * ground.leaves, 0.0) / (1.0 + 0.2 * ground.leaves);
  // Hollows too fine for what is known of the surroundings.
  float hollow = clamp(ground.light.g / max(ground.around.sky.z, 0.05), 0.0, 1.1);
  return vec2(ground.light.r * facing, 0.0) + hollow * vec2(gotFrom(ground.around.ground, ground.normal), gotFrom(ground.around.sky, ground.normal));
}

/** Light of these shares, 1 being open flat ground in the usual light. */
vec3 lightOf(vec2 received, float height, vec3 sun) { return sunLight(height, sun) * received.x + skyLight(height, sun) * received.y; }

vec3 lightOn(Ground ground, float height, vec3 sun) { return lightOf(receivedBy(ground, sun), height, sun); }`;
