import { skyAndAirShader } from "./airShaders.ts";
import { cloudShader } from "./clouds.ts";
import { contactLightShader } from "./contact.ts";
import { brightnessShader } from "./exposure.ts";
import { fadeShader } from "./fade.ts";
import { ceilingShader, coverShader, groundShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { pixelNoiseShader, randomShader } from "./random.ts";
import { sharpenShader } from "./sharpen.ts";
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
/** Whether the map shows photos, which hold the light they were taken in. */
uniform bool u_photos;
/** Whether haze, close shadows, clouds and reflections are worked out. */
uniform bool u_realistic;
/** How much of the trees shows. Without them, a wood is seen from above, like the top of its trees. */
uniform float u_standing;
/** How long the whole picture is exposed. */
uniform float u_exposed;
out vec4 colour;
${groundShader}
${coverShader}
${randomShader}
${lightShader}
${ceilingShader}
${viewShader}
${skyAndAirShader}
${cloudShader}

/**
 * Takes out of a photo the shade it already holds, or there would be two. No ground is bluer than grey: that blue comes from the sky.
 * Hardly any sends back less than 2 % of the light: what looks darker was in the shade.
 */
vec3 withoutItsLight(vec3 own) {
  const float DARKEST = 0.02;
  own.rg = max(own.rg, own.b);
  float grey = dot(own, vec3(0.21, 0.72, 0.07));
  return own + (sqrt(grey * grey + DARKEST * DARKEST) - grey) * vec3(1.0, 1.0, 0.88);
}

/** Colours of the map before any light. Exposed longer, dark ones get lighter while white stays white. */
vec3 coloursAt(vec2 screen, float water) {
  vec4 drawn = textureLod(u_colours, screen, 0.0);
  vec3 own = pow(drawn.rgb / max(drawn.a, 0.01), vec3(2.2));
  if (u_photos) own = mix(withoutItsLight(own), own, water);
  return own * u_gain / (1.0 + (u_gain - 1.0) * own);
}
${waterShader}
${brightnessShader}
${fadeShader}
${contactLightShader}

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
  const float START = 0.6;
  float peak = max(light.r, max(light.g, light.b));
  if (peak < START) return light;
  float held = 1.0 - (1.0 - START) * (1.0 - START) / (peak + 1.0 - 2.0 * START);
  light *= held / peak;
  return mix(vec3(held), light, 1.0 / (0.15 * (peak - held) + 1.0));
}

/** Colours of a light on the screen. As films do, each of the three layers widens the gap between sun and shade, which a screen would flatten. Middle grey stays as it is. */
vec3 coloursOf(vec3 light) {
  const float GREY = 0.18;
  const float CONTRAST = 1.2;
  light = max(light, vec3(0.0)) * u_exposed;
  return pow(toneOf(GREY * pow(light / GREY, vec3(CONTRAST))), vec3(1.0 / 2.2));
}

/** Depth of a pixel. When its middle shows the sky but not its sides, the depth of the ground beside it. */
float depthAt(vec2 screen, float covered) {
  float depth = textureLod(u_depths, screen, 0.0).r;
  if (depth < 1.0 || covered == 0.0) return depth;
  vec2 pixel = 1.0 / vec2(textureSize(u_depths, 0));
  for (int i = 0; i < 4; i++) depth = min(depth, textureLod(u_depths, screen + pixel * (i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5))), 0.0).r);
  return depth;
}

void main() {
  /** Share of the pixel that the ground takes. */
  float covered = textureLod(u_colours, v_place, 0.0).a;
  float depth = depthAt(v_place, covered);
  vec3 lit = vec3(0.0);
  float brightness = 0.0;
  if (depth < 1.0) {
    vec3 point = vec3(v_place, min(depth / u_depthRange, 1.0));
    Seen seen = lookAt(point * 2.0 - 1.0);
    vec3 sun = sunAt(seen.place);
    float distance = length(seen.path);
    float level = levelFrom(distance);
    Ground ground = groundAt(seen.place, level);
    vec4 leaf = textureLod(u_shapes, v_place, 0.0);
    vec2 contact = u_standing > 0.0 ? mix(vec2(1.0), contactAt(v_place, dot(seen.path, u_rays[2])), u_standing) : vec2(1.0);
    // Of what is in the sky of a wood, only the mountains around hide the sun from its top, and from all but the lowest leaves.
    float top = max(leaf.a, ground.cover.g * (1.0 - u_standing));
    if (top > 0.0) {
      float reached = smoothstep(-4.0, 4.0, seen.height + CANOPY * (1.0 - leaf.a) - ceilingAt(seen.place, 0));
      ground.light.r = mix(ground.light.r, reached, top);
      ground.normal = normalize(ground.normal * (1.0 - leaf.a) + leaf.rgb * 2.0 - leaf.a);
      ground.leaves = leaf.a;
    }
    ground.light *= contact;
    if (u_realistic) ground.light.r *= sunUnderClouds(seen.place, seen.height, sun, distance * u_pixelAngle);
    float water = smoothstep(0.35, 0.65, ground.cover.r);
    vec3 own = coloursAt(v_place, water);
    // Old light tints the glaciers of the photos green and blue.
    float grey = dot(own, vec3(0.21, 0.72, 0.07));
    own = mix(own, grey * vec3(0.97, 1.0, 1.04), 0.8 * ground.cover.b);
    lit = own * lightOn(ground, seen.height, sun);
    if (u_realistic && water > 0.0) lit = mix(lit, waterSeen(lit, seen, ground, level, sun), water);
    if (u_realistic) lit = throughAir(lit, v_place, distance);
    brightness = written(lit);
    lit = fadeIn(coloursOf(lit), point, seen);
  }
  if (depth == 1.0 || covered < 0.99) {
    vec3 ray = normalize(u_rays * vec3(v_place * 2.0 - 1.0, 1.0));
    vec3 sun = sunAt(u_eyePlace);
    vec3 sky = SPACE + sunSeen(ray, sun, u_eyeHeight) + skySeen(ray, sun, true);
    if (u_realistic) sky = throughClouds(sky, u_eyePlace, u_eyeHeight, ray, sun);
    lit = mix(coloursOf(sky), lit, depth == 1.0 ? 0.0 : covered);
  }
  colour = vec4(lit, brightness);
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
