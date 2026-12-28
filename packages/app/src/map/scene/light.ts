import * as twgl from "twgl.js";
import { LIGHT_ALTITUDES, lightTable } from "../../data/sun.ts";
import { groundShader } from "./groundShaders.ts";

/** Water, woods and glaciers at a place. */
export const coverShader = `
vec3 onLevel(vec2 place, int level) { return vec3((pixelOf(place, level) + u_windows[level].zw) / float(SIZE), layerOf(level)); }

vec3 coverIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec4 cover = textureLod(u_covers, onLevel(place, level), 0.0);
    if (cover.a > 0.99) return cover.rgb;
  }
  return vec3(0.0);
}`;

/** Reads the ground at a place, with the light it gets. */
export const lightShader = `
${groundShader}
${coverShader}
/** Where the sun is, seen from the centre of the Earth. */
uniform vec3 u_sunward;
/** Direction of the usual sun, the same everywhere, or nothing once a time is chosen. */
uniform vec3 u_usualSun;
uniform sampler2D u_lightTable;
uniform float u_exposure;
uniform vec3 u_sunOutside;
uniform float u_relief;

const vec3 MOONLIGHT = vec3(0.02, 0.026, 0.04);

/** Direction of the sun at a place: east, south and up. */
vec3 sunAt(vec2 place) { return u_usualSun == vec3(0.0) ? u_sunward * axesAt(place) : u_usualSun; }

/** Rows: light of the sun on a slope that faces it, light from everywhere else. */
vec3 lightOf(vec3 sun, float row) {
  float altitude = degrees(asin(clamp(sun.z, -1.0, 1.0)));
  vec3 light = textureLod(u_lightTable, vec2((altitude - float(${LIGHT_ALTITUDES[0]})) / float(${LIGHT_ALTITUDES[1] - LIGHT_ALTITUDES[0]}), (row + 0.5) / 2.0), 0.0).rgb;
  return light * u_exposure + (row > 0.0 ? MOONLIGHT : vec3(0.0));
}

struct Ground {
  vec3 normal;
  /** Share of the sun, then of the sky, that gets there. */
  vec2 light;
  /** Water, woods and glaciers. */
  vec3 cover;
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
  return Ground(vec3(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.01))), light.rg, cover);
}

/** Light received by the ground, 1 being open flat ground in the usual light. */
vec3 lightOn(Ground ground, vec3 sun) {
  // The sky and the slopes in front are brighter on the side of the sun, which gives a shape to what is in the shade.
  vec3 brightest = normalize(vec3(sun.xy, 1.0));
  float open = ground.light.g * (1.0 + dot(ground.normal, brightest)) / (1.0 + brightest.z);
  vec3 direct = lightOf(sun, 0.0);
  vec3 around = lightOf(sun, 1.0);
  // Slopes only change the light of flat ground, which gives the colour of the hour.
  vec3 onFlat = direct * max(sun.z, 0.0) + around;
  vec3 received = direct * ground.light.r * max(dot(ground.normal, sun), 0.0) + around * open;
  return onFlat * pow(received / onFlat, vec3(u_relief));
}`;

export function createLightTable(gl: WebGL2RenderingContext) {
  const { width, data } = lightTable();
  return twgl.createTexture(gl as unknown as WebGLRenderingContext, {
    width, height: 2, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, src: data, minMag: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE, auto: false,
  });
}
