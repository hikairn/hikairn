import { skyAndAirShader } from "./airShaders.ts";
import { canopyShader } from "./canopy.ts";
import { standingShader } from "./buildingShaders.ts";
import { cloudShader } from "./clouds.ts";
import { contourShader } from "./contourShader.ts";
import { contactLightShader } from "./contact.ts";
import { brightnessShader } from "./exposure.ts";
import { facetsShader } from "./facets.ts";
import { fadeShader } from "./fade.ts";
import { coverShader, groundShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { pixelNoiseShader, randomShader } from "./random.ts";
import { edgesShader } from "./edges.ts";
import { lensShader } from "./lens.ts";
import { sharpenShader } from "./sharpen.ts";
import { stretchShader } from "./stretch.ts";
import { toneShader } from "./tone.ts";
import { shownShader, treePlaceShader } from "./treeShaders.ts";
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
/** What makes the ground send back the light that it really does. */
uniform float u_tone;
/** Whether the map shows photos, which hold the light they were taken in. */
uniform bool u_photos;
/** Whether haze, close shadows, clouds and reflections are worked out. */
uniform bool u_realistic;
/** Whether trees are drawn up to where they fade. Without them, a wood is seen from above, like the top of its trees. */
uniform bool u_standing;
out vec4 colour;
${groundShader}
${coverShader}
${randomShader}
${lightShader}
${viewShader}
${skyAndAirShader}
${cloudShader}

/** Usual colours of ice and of walls. */
uniform vec3 u_ice;
uniform vec3 u_wall;

/**
 * Takes out of a photo the light and the tint it already holds. No ground is bluer than grey: that blue comes from the sky.
 * Leaves take in blue as much as red, so what sends back almost as much blue as green has no leaves, and is not green either.
 * Hardly any ground sends back less than 2 % of the light: what looks darker was in the shade.
 */
vec3 withoutItsLight(vec3 own) {
  const float DARKEST = 0.02;
  own.rg = max(own.rg, own.b);
  own.g = mix(own.g, min(own.g, own.r), smoothstep(0.45, 0.7, own.b / max(own.g, 0.001)));
  float grey = dot(own, vec3(0.21, 0.72, 0.07));
  return own + (sqrt(grey * grey + DARKEST * DARKEST) - grey) * vec3(1.0, 1.0, 0.88);
}

/** No ground sends back more light than fresh snow. What looks brighter got more light than was found, so it comes gently to that limit. */
vec3 upToSnow(vec3 own) {
  const float SNOW = 0.9;
  float most = max(own.r, max(own.g, own.b)) / SNOW;
  return own / pow(1.0 + pow(most, 8.0), 0.125);
}

float brightnessIn(vec3 light) { return dot(light, vec3(0.21, 0.72, 0.07)); }

/** Share of the light that the ground sends back, for a colour of the map in linear light. */
vec3 reflectedBy(vec3 own, float water, float held) {
  if (u_photos) own = mix(upToSnow(withoutItsLight(own / held)), own, water);
  return own * u_tone / (1.0 + (u_tone - 1.0) * own);
}
/** The same for a colour that was chosen. */
vec3 reflectedBy(vec3 chosen) { return reflectedBy(pow(chosen, vec3(2.2)), 1.0, 1.0); }

/** Light held by a photo where it has a colour. The part after the comma blends a level with the next. */
float heldIn(vec3 own, vec2 place, float level) {
  if (!u_photos) return 1.0;
  float sent = brightnessIn(own);
  int first = int(level);
  return mix(1.0, mix(heldAt(place, first, sent), heldAt(place, first + 1, sent), fract(level)), u_local);
}

/** Colours of the map around a point of the screen, in linear light, as a mean over 2 ^ level pixels. */
vec3 coloursAt(vec2 screen, float level) {
  vec4 drawn = textureLod(u_colours, screen, level);
  return pow(drawn.rgb / max(drawn.a, 0.01), vec3(2.2));
}
${waterShader}
${brightnessShader}
${fadeShader}
${contactLightShader}
${standingShader}
${shownShader}
${facetsShader}
${treePlaceShader}
${canopyShader}
${stretchShader}
${contourShader}

${toneShader}

const vec3 SPACE = vec3(0.002);

/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;

vec3 sunSeen(vec3 ray, vec3 sun, float height) {
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  return sunThrough(height, ray.z) * inside * 20.0 * u_airShown;
}

/** Depth of a pixel. When its middle shows the sky but not its sides, the depth of the ground beside it. */
float depthAt(vec2 screen, float covered) {
  float depth = textureLod(u_depths, screen, 0.0).r;
  if (depth < 1.0 || covered == 0.0) return depth;
  vec2 pixel = 1.0 / vec2(textureSize(u_depths, 0));
  for (int i = 0; i < 4; i++) depth = min(depth, textureLod(u_depths, screen + pixel * (i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5))), 0.0).r);
  return depth;
}

/** What is behind everything, in a direction of the screen. */
vec3 skyBehind() {
  vec3 ray = normalize(u_rays * vec3(v_place * 2.0 - 1.0, 1.0));
  vec3 sun = sunAt(u_eyePlace);
  vec3 sky = SPACE + sunSeen(ray, sun, u_eyeHeight) + skySeen(ray, sun, true);
  return u_realistic ? throughClouds(sky, u_eyePlace, u_eyeHeight, ray, sun) : sky;
}

/** Share of the ground at some distance that the curve of the Earth would hide. A flat map goes on beyond the horizon. */
float beyondHorizon(float distance, float height) {
  return (1.0 - u_round) * smoothstep(0.6, 1.0, distance / (toHorizon(max(u_eyeHeight, 1.0)) + toHorizon(max(height, 1.0))));
}

void main() {
  /** Share of the pixel that the ground takes. */
  float covered = textureLod(u_colours, v_place, 0.0).a;
  float depth = depthAt(v_place, covered);
  vec3 lit = vec3(0.0);
  float brightness = 0.0;
  Seen seen = lookAt(vec3(v_place, min(depth / u_depthRange, 1.0)) * 2.0 - 1.0);
  float contour = contourAt(seen.height);
  if (depth < 1.0) {
    vec3 point = vec3(v_place, min(depth / u_depthRange, 1.0));
    vec3 sun = sunAt(seen.place);
    float distance = length(seen.path);
    float level = levelFrom(distance);
    Ground ground = groundAt(seen.place, level);
    vec4 side = textureLod(u_shapes, v_place, 0.0);
    bool wall = isWall(side.a);
    bool built = isBuilt(side.a);
    if (built) {
      side.a = 1.0;
      // Whatever covers the ground is under the building.
      ground.cover = vec3(0.0);
    }
    float standing = u_standing ? shownAt(distance) : 0.0;
    vec2 contact = standing > 0.0 ? mix(vec2(1.0), contactAt(v_place, dot(seen.path, u_rays[2])), standing) : vec2(1.0);
    // Of what is in the sky of a wood, only the mountains around hide the sun from its top, and from all but the lowest leaves.
    Canopy canopy = canopyAt(seen, ground, distance, side.a);
    side = mix(side, vec4(canopy.normal * 0.5 + 0.5, 1.0), canopy.share);
    contact *= mix(vec2(1.0), canopy.light, canopy.share);
    Standing over = Standing(side, built ? 0.0 : side.a, max(side.a, woodOf(ground.cover.g) * (1.0 - standing)), 0.0, contact);
    if (over.top > 0.0) over.reached = smoothstep(-4.0, 4.0, seen.height + ground.cover.g * (1.0 - side.a) - ceilingAt(seen.place, 0));
    if (u_realistic) over.contact.x *= sunUnderClouds(seen.place, seen.height, sun, distance * u_pixelAngle);
    vec2 received = receivedByFacets(seen, ground, distance, over, sun);
    ground = under(ground, over);
    float water = smoothstep(0.35, 0.65, ground.cover.r);
    // The sea never thaws close to the poles, where maps stop.
    float frozen = water * smoothstep(sin(radians(80.0)), sin(radians(84.0)), abs(tanh(stretchedLatitude(seen.place))));
    vec3 own = coloursOnSlope(seen, ground, over.side.a, distance);
    if (u_photos) own = mix(own, waterIn(own), water);
    own = mix(reflectedBy(own, water, heldIn(own, seen.place, level)), reflectedBy(u_ice), frozen);
    water -= frozen;
    if (canopy.share > 0.0) {
      vec3 wood = pow(canopy.own, vec3(2.2));
      own = mix(own, reflectedBy(wood, 0.0, heldIn(wood, seen.place, level)), canopy.share);
    }
    if (wall) own = reflectedBy(u_wall);
    own = mix(own, reflectedBy(u_contour), contour * (1.0 - water) * (1.0 - over.top));
    // Old light tints the glaciers of the photos green and blue.
    float grey = dot(own, vec3(0.21, 0.72, 0.07));
    own = mix(own, grey * vec3(0.97, 1.0, 1.04), 0.8 * ground.cover.b);
    if (u_realistic) own = mix(own, depthsOf(own), water);
    lit = own * lightOf(received, seen.height, sun);
    if (u_realistic && water > 0.0) lit = mix(lit, waterSeen(lit, seen, ground, level, sun), water);
    if (u_realistic) lit = throughAir(lit, v_place, distance);
    brightness = written(lit);
    float beyond = beyondHorizon(distance, seen.height);
    if (beyond > 0.0) lit = mix(lit, skyBehind(), beyond);
    lit = fadeIn(coloursOf(lit), point, seen);
  }
  if (depth == 1.0 || covered < 0.99) {
    lit = mix(coloursOf(skyBehind()), lit, depth == 1.0 ? 0.0 : covered);
  }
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
