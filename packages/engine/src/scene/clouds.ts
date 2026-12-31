import type { ProgramInfo } from "twgl.js";
import { createTable, fillTable } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** The same number for the same cell of a grid, on every device. */
const randomShader = `
uint mixedFrom(ivec2 cell) {
  uvec2 seed = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  return (seed.x ^ seed.y) * 1597334677u;
}`;

/** Size of the pattern of clouds compared to the world. It repeats, so that it stays precise anywhere. */
const PATTERN = 2 ** 8;
const PIXELS = 512;
/** Sizes of noise added up, each half as wide as the one before, and cells of the widest across the pattern. */
const [OCTAVES, CELLS] = [6, 8];

/** Noise on noise, which repeats from one side to the other. */
const patternShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
out vec4 color;
${randomShader}

float random(ivec2 cell, int cells) { return float(mixedFrom(cell & (cells - 1)) >> 8) / 16777216.0; }

float noise(vec2 place, int cells) {
  vec2 position = place * float(cells);
  ivec2 cell = ivec2(floor(position));
  vec2 part = fract(position);
  part *= part * (3.0 - 2.0 * part);
  return mix(mix(random(cell, cells), random(cell + ivec2(1, 0), cells), part.x), mix(random(cell + ivec2(0, 1), cells), random(cell + 1, cells), part.x), part.y);
}

float layers(vec2 place) {
  float sum = 0.0;
  for (int octave = 0; octave < ${OCTAVES}; octave++) sum += noise(place + float(octave) * 0.137, ${CELLS} << octave) * exp2(-float(octave) - 1.0);
  return sum;
}

void main() {
  // Winds of high altitude pull clouds into wisps.
  vec2 pulled = v_place + 0.06 * vec2(layers(v_place + 0.31), layers(v_place + 0.77));
  color = vec4(layers(pulled), 0.0, 0.0, 1.0);
}`;

/** Thin clouds of fair weather, high above the summits. They belong to the world, like the ground. */
export const cloudShader = `
uniform sampler2D u_clouds;
uniform vec2 u_cloudPattern;
/** Height of the clouds, then those between which the eye goes through them, in meters. */
const float CLOUDS = 9000.0;
const vec2 CROSSED = vec2(5500.0, 8000.0);
/** Values of the pattern from which there is a cloud, then the thickest one. */
const vec2 THICKNESS = vec2(0.54, 0.86);
/** Most light that clouds hold back. */
const float DENSEST = 0.7;
/** How steep the ray must be for clouds to start to show, then to show in full. */
const vec2 STEEP = vec2(0.03, 0.25);

/** Share of the light that clouds hold back, over a footprint in meters. */
float cloudsAt(vec2 place, vec2 along, vec2 across) {
  float size = metersAt(place) / float(${PATTERN});
  return smoothstep(THICKNESS.x, THICKNESS.y, textureGrad(u_clouds, place * float(${PATTERN}) + u_cloudPattern, along / size, across / size).r);
}

/** Adds the clouds that a ray meets on its way to space. */
vec3 throughClouds(vec3 light, vec2 place, float height, vec3 ray, vec3 sun) {
  // The map is also seen from above the clouds. They are not drawn then, even in reflections on the sea.
  float below = 1.0 - smoothstep(CROSSED.x, CROSSED.y, max(height, u_eyeHeight));
  if (below == 0.0 || ray.z <= 0.0) return light;
  float above = CLOUDS - height;
  float distance = 2.0 * above / (ray.z + sqrt(ray.z * ray.z + 2.0 * above / EARTH_RADIUS));
  float rise = ray.z + distance / EARTH_RADIUS;
  vec2 way = normalize(ray.xy);
  float footprint = distance * u_pixelAngle;
  // Seen from the side, wisps merge into a veil.
  float amount = DENSEST * below * smoothstep(STEEP.x, STEEP.y, rise) * cloudsAt(place + ray.xy * distance / metersAt(place), way * footprint / rise, vec2(-way.y, way.x) * footprint);

  // Distant clouds fade into the air in front of them.
  vec2 crossed = THINNING * (exp(-height / THINNING) - exp(-CLOUDS / THINNING)) * distance / above;
  vec3 clear = exp(-MOLECULES * crossed.x - HAZE_LOST * crossed.y);
  float glow = 0.35 + 0.8 * pow(max(dot(ray, sun), 0.0), 12.0);
  return mix(light, sunLight(CLOUDS, sun) * glow + skyLight(CLOUDS, sun) * 0.6, amount * clear * u_airShown);
}
`;

export const createCloudProgram = (gl: WebGL2RenderingContext) => createSquareProgram(gl, patternShader);

export function drawClouds(gl: WebGL2RenderingContext, program: ProgramInfo) {
  const table = createTable(gl, [PIXELS, PIXELS], { format: gl.R8, levels: Math.log2(PIXELS) + 1, wrap: gl.REPEAT });
  fillTable(gl, table, program, {});
  return table.texture;
}

/** Where the pattern is, computed in double precision. */
export const cloudUniforms = (origin: readonly number[], clouds: WebGLTexture) => ({ u_clouds: clouds, u_cloudPattern: origin.map((place) => (place * PATTERN) % 1) });
