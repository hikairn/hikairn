import { skyAndAirShader } from "./airShaders.ts";
import { cloudShader } from "./clouds.ts";
import { contactLightShader } from "./contact.ts";
import { fadeShader } from "./fade.ts";
import { ceilingShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { pixelNoiseShader } from "./random.ts";
import { sharpenShader } from "./sharpen.ts";
import { FAR, treeShader } from "./treeShaders.ts";
import { viewShader } from "./view.ts";
import { waterShader } from "./water.ts";

/**
 * Lights what the map has drawn so far, whether photos or colours: the sun, the sky and the air in between.
 * Everything is worked out for each pixel of the screen, from its place in the world.
 */
export const sceneShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform sampler2D u_shapes;
uniform float u_depthRange;
uniform float u_gain;
/** Whether close shadows, clouds and reflections are worked out. */
uniform bool u_realistic;
out vec4 colour;
${treeShader}
${lightShader}
${ceilingShader}
${viewShader}
${skyAndAirShader}
${cloudShader}

/** Colours of the map before any light. Longer exposed, dark ones get lighter while white stays white. */
vec3 coloursAt(vec2 screen) {
  vec3 own = pow(textureLod(u_colours, screen, 0.0).rgb, vec3(2.2));
  return own * u_gain / (1.0 + (u_gain - 1.0) * own);
}
${waterShader}
${fadeShader}
${contactLightShader}

/** A photo shows the top of a wood. The ground under its trees is in their shade, as far as trees are drawn. */
float underTrees(Ground ground, float distance) {
  return 0.72 * ground.cover.g * leafy(textureLod(u_colours, v_place, 0.0).rgb) * (1.0 - smoothstep(0.6, 1.0, distance / ${FAR.toFixed(1)}));
}

const vec3 SPACE = vec3(0.002);

/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;

vec3 sunSeen(vec3 ray, vec3 sun, float height) {
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  return sunThrough(height, ray.z) * inside * 20.0 * u_airShown;
}

/**
 * Keeps colours true and only holds back the brightest, as Khronos PBR Neutral, https://github.com/KhronosGroup/ToneMapping.
 * Its first step is left out: it removes the shine of a smooth surface, which neither photos nor drawn maps have.
 */
vec3 toneOf(vec3 light) {
  const float START = 0.76;
  float peak = max(light.r, max(light.g, light.b));
  if (peak < START) return light;
  float held = 1.0 - (1.0 - START) * (1.0 - START) / (peak + 1.0 - 2.0 * START);
  light *= held / peak;
  return mix(vec3(held), light, 1.0 / (0.15 * (peak - held) + 1.0));
}

/** Colours of a light on the screen. */
vec3 coloursOf(vec3 light) { return pow(toneOf(light), vec3(1.0 / 2.2)); }

void main() {
  float depth = textureLod(u_depths, v_place, 0.0).r;
  vec3 lit;
  if (depth < 1.0) {
    vec3 point = vec3(v_place, min(depth / u_depthRange, 1.0));
    Seen seen = lookAt(point * 2.0 - 1.0);
    vec3 sun = sunAt(seen.place);
    float distance = length(seen.path);
    float level = levelFrom(distance);
    Ground ground = groundAt(seen.place, level);
    vec4 leaf = textureLod(u_shapes, v_place, 0.0);
    bool close = u_realistic && u_round == 0.0;
    vec2 contact = close ? contactAt(v_place, dot(seen.path, u_rays[2])) : vec2(1.0);
    if (leaf.a > 0.0) {
      // The trees and the mountains around only hide the sun from the lowest leaves.
      float reached = smoothstep(-4.0, 4.0, seen.height - ceilingAt(seen.place, 0));
      ground.light.r = mix(ground.light.r, reached, leaf.a);
      ground.normal = normalize(mix(ground.normal, leaf.rgb * 2.0 - 1.0, leaf.a));
      ground.leaves = leaf.a;
    }
    ground.light *= contact;
    if (u_realistic) ground.light.r *= sunUnderClouds(seen.place, seen.height, sun, distance * u_pixelAngle);
    vec3 own = coloursAt(v_place);
    // Old light tints the glaciers of the photos green and blue.
    float grey = dot(own, vec3(0.21, 0.72, 0.07));
    own = mix(own, grey * vec3(0.97, 1.0, 1.04), 0.8 * ground.cover.b);
    if (close) own *= 1.0 - underTrees(ground, distance) * (1.0 - leaf.a);
    lit = own * lightOn(ground, seen.height, sun);
    float water = smoothstep(0.35, 0.65, ground.cover.r);
    if (u_realistic && water > 0.0) lit = mix(lit, waterSeen(lit, seen, ground, level, sun), water);
    lit = fadeIn(coloursOf(throughAir(lit, v_place, distance)), point, seen);
  } else {
    vec3 ray = normalize(u_rays * vec3(v_place * 2.0 - 1.0, 1.0));
    vec3 sun = sunAt(u_eyePlace);
    lit = SPACE + sunSeen(ray, sun, u_eyeHeight) + skySeen(ray, sun, true);
    lit = coloursOf(u_realistic ? throughClouds(lit, u_eyePlace, u_eyeHeight, ray, sun) : lit);
  }
  colour = vec4(lit, 1.0);
}`;

/** Puts the result on the screen. */
export const screenShader = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_lit;
out vec4 colour;
${sharpenShader}
${pixelNoiseShader}

void main() {
  // A little noise hides the steps between close shades of the sky.
  colour = vec4(sharpAt(u_lit, ivec2(gl_FragCoord.xy)) + (pixelNoise() - 0.5) / 255.0, 1.0);
}`;
