import { skyAndAirShader } from "./airShaders.ts";
import { cloudShader } from "./clouds.ts";
import { contourShader } from "./contourShader.ts";
import { coverShader } from "./Cover.ts";
import { contactLightShader } from "./contact.ts";
import { brightnessShader } from "./exposure.ts";
import { facetsShader } from "./facets.ts";
import { groundShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { mapShader } from "./mapShader.ts";
import { pixelNoiseShader } from "./random.ts";
import { edgesShader } from "./edges.ts";
import { lensShader } from "./lens.ts";
import { sharpenShader } from "./sharpen.ts";
import { toneShader } from "./tone.ts";
import { viewShader } from "./view.ts";
import { waterShader } from "./water.ts";

/**
 * Lights what the map has drawn so far: the sun, the sky and the air in between.
 * Everything is worked out for each pixel of the screen, from its place in the world.
 */
export const sceneShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_shapes;
/** Whether some buildings are drawn. */
uniform bool u_standing;
uniform vec3 u_ice;
out vec4 colour;
${groundShader}
${lightShader}
${viewShader}
${skyAndAirShader}
${cloudShader}

${mapShader}
${waterShader}
${brightnessShader}
${contactLightShader}
${facetsShader}
${contourShader}
${coverShader}

${toneShader}

/** Latitude where maps end in the south, as places are given. Their last row goes on to the pole, and holds some sea under the ice shelves, which would reach it. */
const float MAPS_END = 0.9952;

const vec3 SPACE = vec3(0.002);

/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;

vec3 sunSeen(vec3 ray, vec3 sun, float height) {
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  return sunThrough(height, ray.z) * inside * 20.0 * u_airShown;
}

/** What is behind everything, in a direction of the screen. */
vec3 skyBehind() {
  vec3 ray = normalize(u_rays * vec3(v_place * 2.0 - 1.0, 1.0));
  vec3 sun = sunAt(u_eyePlace);
  vec3 sky = SPACE + sunSeen(ray, sun, u_eyeHeight) + skySeen(ray, sun, true);
  return throughClouds(sky, u_eyePlace, u_eyeHeight, ray, sun);
}

/** Share of the ground at some distance that the curve of the Earth would hide. A flat map goes on beyond the horizon. */
float beyondHorizon(float distance, float height) {
  return (1.0 - u_round) * smoothstep(0.6, 1.0, distance / (toHorizon(max(u_eyeHeight, 1.0)) + toHorizon(max(height, 1.0))));
}

void main() {
  float depth = textureLod(u_depths, v_place, 0.0).r;
  vec3 lit = vec3(0.0);
  float brightness = 0.0;
  Seen seen = lookAt(vec3(v_place, min(depth / u_depthRange, 1.0)) * 2.0 - 1.0);
  float distance = length(seen.path);
  float level = levelFrom(distance);
  // As measured: the triangles that the map draws change with the zoom, and stop short of the poles.
  float height = heightAt(seen.place, level);
  float contour = contourAt(seen, height);
  float beyond = depth < 1.0 ? beyondHorizon(distance, height) : 0.0;
  // Asked for once, as each place that asks makes the shader longer to prepare.
  vec3 behind = depth == 1.0 || beyond > 0.0 ? skyBehind() : vec3(0.0);
  if (depth < 1.0) {
    vec3 sun = sunAt(seen.place);
    Ground ground = groundAt(seen.place, level);
    vec4 side = textureLod(u_shapes, v_place, 0.0);
    // Whatever covers the ground is under the building.
    ground.water *= 1.0 - side.a;
    vec2 contact = u_standing ? contactAt(v_place, dot(seen.path, u_rays[2])) : vec2(1.0);
    vec2 received = receivedByFacets(seen, ground, distance, Standing(side, contact), sun);
    float water = smoothstep(0.35, 0.65, ground.water);
    vec3 painted = u_origin + seen.place.y > MAPS_END ? u_ice : textureLod(u_colours, v_place, 0.0).rgb;
    vec3 own = reflectedBy(covered(painted, seen.place, distance));
    own = mix(own, reflectedBy(u_contour), contour * (1.0 - water) * (1.0 - side.a));
    lit = own * lightOf(received, height, sun);
    lit = underSky(lit, water, seen.path / distance, sun);
    lit = throughAir(lit, v_place, distance);
    brightness = written(lit);
    lit = coloursOf(mix(lit, behind, beyond));
  }
  if (depth == 1.0) lit = coloursOf(behind);
  colour = vec4(lit, brightness);
}`;

/** Puts the result on the screen. */
export const screenShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_lit;
out vec4 colour;
${sharpenShader}
${edgesShader}
${lensShader}
${pixelNoiseShader}

void main() {
  // A little noise hides the steps between close shades of the sky.
  colour = vec4(throughLens(smoothAt(u_lit, v_place), v_place) + (pixelNoise() - 0.5) / 255.0, 1.0);
}`;
