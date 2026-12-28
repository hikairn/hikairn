import * as twgl from "twgl.js";
import { square } from "./square.ts";

/** Size of the pattern of clouds compared to the world. It repeats, so that it stays precise anywhere. */
const PATTERN = 2 ** 8;
const PIXELS = 512;

/** Noise on noise, which repeats from one side to the other. */
const patternShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
out vec4 colour;

float random(ivec2 cell, int cells) {
  uvec2 seed = uvec2(cell & (cells - 1)) * uvec2(1597334677u, 3812015801u);
  return float(((seed.x ^ seed.y) * 1597334677u) >> 8) / 16777216.0;
}

float noise(vec2 place, int cells) {
  vec2 position = place * float(cells);
  ivec2 cell = ivec2(floor(position));
  vec2 part = fract(position);
  part *= part * (3.0 - 2.0 * part);
  return mix(mix(random(cell, cells), random(cell + ivec2(1, 0), cells), part.x), mix(random(cell + ivec2(0, 1), cells), random(cell + 1, cells), part.x), part.y);
}

float layers(vec2 place) {
  float sum = 0.0;
  for (int octave = 0; octave < 6; octave++) sum += noise(place + float(octave) * 0.137, 8 << octave) * exp2(-float(octave) - 1.0);
  return sum;
}

void main() {
  // Winds of high altitude pull clouds into wisps.
  vec2 pulled = v_place + 0.06 * vec2(layers(v_place + 0.31), layers(v_place + 0.77));
  colour = vec4(layers(pulled), 0.0, 0.0, 1.0);
}`;

/** Thin clouds of fair weather, high above the summits. They belong to the world, like the ground. */
export const cloudShader = `
uniform sampler2D u_clouds;
uniform vec2 u_cloudPattern;
const float CLOUDS = 9000.0;

/** Share of the light that clouds hold back, over a footprint in metres. */
float cloudsAt(vec2 place, vec2 along, vec2 across) {
  float size = metresAt(place) / float(${PATTERN});
  return smoothstep(0.5, 0.78, textureGrad(u_clouds, place * float(${PATTERN}) + u_cloudPattern, along / size, across / size).r);
}

/** Adds the clouds that a ray meets on its way to space. */
Air throughClouds(Air air, vec2 place, float height, vec3 ray, vec3 sun, vec3 ambient) {
  // The map is also seen from above the clouds, which then hide nothing.
  float below = 1.0 - smoothstep(5500.0, 8000.0, height);
  if (below == 0.0 || ray.z <= 0.0) return air;
  float above = CLOUDS - height;
  float distance = 2.0 * above / (ray.z + sqrt(ray.z * ray.z + 2.0 * above / EARTH_RADIUS));
  float rise = ray.z + distance / EARTH_RADIUS;
  vec2 way = normalize(ray.xy);
  float footprint = distance * u_pixelAngle;
  float amount = 0.7 * below * cloudsAt(place + ray.xy * distance / metresAt(place), way * footprint / rise, vec2(-way.y, way.x) * footprint);

  // Distant clouds fade into the air in front of them.
  vec2 crossed = THINNING * (exp(-height / THINNING) - exp(-CLOUDS / THINNING)) * distance / above;
  vec3 clear = exp(-MOLECULES * crossed.x - HAZE * crossed.y);
  float glow = 0.35 + 0.8 * pow(max(dot(ray, sun), 0.0), 12.0);
  vec3 light = (u_sunOutside * sunThrough(CLOUDS, sun.z) * glow + ambient / u_exposure * 0.6) * pow(u_exposure, 0.55);
  return Air(mix(air.light, light, amount * clear), air.clear * (1.0 - amount));
}

/** Share of the sun that gets through the clouds to a place. */
float sunUnderClouds(vec2 place, float height, vec3 sun, float footprint) {
  if (u_round == 1.0) return 1.0;
  vec2 there = place + sun.xy / max(sun.z, 0.15) * (CLOUDS - height) / metresAt(place);
  // The sun is wide, which blurs the shadows of what is this high.
  float blur = max(footprint, 700.0);
  return 1.0 - 0.3 * (1.0 - u_round) * cloudsAt(there, vec2(blur, 0.0), vec2(0.0, blur));
}`;

export function createClouds(gl: WebGL2RenderingContext) {
  const context = gl as unknown as WebGLRenderingContext;
  const { program } = twgl.createProgramInfo(context, [square, patternShader]);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, Math.log2(PIXELS) + 1, gl.R8, PIXELS, PIXELS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  // Clouds near the horizon are seen from the side.
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const [target, vertices] = [gl.createFramebuffer(), gl.createVertexArray()];
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, PIXELS, PIXELS);
  for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND, gl.SCISSOR_TEST]) gl.disable(test);
  gl.colorMask(true, true, true, true);
  gl.useProgram(program);
  gl.bindVertexArray(vertices);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.deleteFramebuffer(target);
  gl.deleteVertexArray(vertices);
  gl.deleteProgram(program);
  return texture;
}

/** Where the pattern is, computed in double precision. */
export const cloudUniforms = (origin: readonly number[], clouds: WebGLTexture) => ({ u_clouds: clouds, u_cloudPattern: origin.map((place) => (place * PATTERN) % 1) });
