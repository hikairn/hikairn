import * as twgl from "twgl.js";
import { drawSquare, square } from "./square.ts";

const PIXELS = 64;
/** Patterns across the world, from the widest to the finest: about 110, 27 and 7 metres in the Alps. */
const PATTERNS = [2 ** 18, 2 ** 20, 2 ** 22];

/** A block of matter: how rough it is at each point, and which way its bumps lean. It repeats on every side. */
const blockShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform float u_layer;
out vec4 colour;

vec3 leaning(ivec3 cell, int cells) {
  uvec3 seed = uvec3(cell & (cells - 1)) * uvec3(1597334677u, 3812015801u, 2798796415u);
  uint mixed = (seed.x ^ seed.y ^ seed.z) * 1597334677u;
  return vec3((uvec3(mixed) * uvec3(1u, 48271u, 69621u)) >> 16) / 32767.5 - 1.0;
}

float noise(vec3 place, int cells) {
  vec3 position = place * float(cells);
  ivec3 cell = ivec3(floor(position));
  vec3 part = fract(position);
  vec3 smooth_ = part * part * part * (part * (part * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    ivec3 corner = ivec3(i & 1, i >> 1 & 1, i >> 2);
    vec3 share = mix(1.0 - smooth_, smooth_, vec3(corner));
    sum += share.x * share.y * share.z * dot(leaning(cell + corner, cells), part - vec3(corner));
  }
  return sum;
}

/** Sharp ridges with hollows between them, as rocks and tufts have. */
float roughness(vec3 place) {
  float sum = 0.0;
  for (int octave = 0; octave < 4; octave++) sum += (1.0 - 2.4 * abs(noise(place + float(octave) * 0.37, 4 << octave))) * exp2(-float(octave) - 1.0);
  return sum;
}

void main() {
  vec3 place = vec3(v_place, u_layer);
  float here = roughness(place);
  vec2 side = vec2(1.0 / ${PIXELS.toFixed(1)}, 0.0);
  vec3 rise = vec3(roughness(place + side.xyy), roughness(place + side.yxy), roughness(place + side.yyx)) - here;
  colour = vec4(clamp(rise * 2.0 + 0.5, 0.0, 1.0), clamp(here, 0.0, 1.0));
}`;

/** Gives matter to the ground. Being a block, it never stretches, however steep the slope. */
export const grainShader = `
uniform mediump sampler3D u_grain;
uniform vec2 u_grainPlaces[${PATTERNS.length}];
const float GRAINS[${PATTERNS.length}] = float[](${PATTERNS.map((pattern) => pattern.toFixed(1)).join(", ")});

/** Lean of the bumps, then how much light the hollows lose, for a footprint in metres. */
vec4 grainAt(vec2 place, float height, float metres, float steep, float footprint) {
  vec4 sum = vec4(0.0);
  vec3 bent = vec3(0.0);
  for (int i = 0; i < ${PATTERNS.length}; i++) {
    float size = metres / GRAINS[i];
    float smaller = log2(max(footprint / size * ${PIXELS.toFixed(1)}, 1.0));
    if (smaller > 4.0) continue;
    vec3 point = vec3(place * GRAINS[i] + u_grainPlaces[i], height / size);
    vec4 grain = textureLod(u_grain, point, smaller);
    if (steep > 0.0) {
      // Rock breaks along its beds, and cracks from top to bottom. Larger bumps bend both.
      vec4 beds = textureLod(u_grain, vec3(point.xy * 0.45, point.z * 1.2) + bent, smaller);
      vec4 cracks = textureLod(u_grain, vec3(point.xy * 1.1, point.z * 0.5) + bent.yzx, smaller);
      grain = mix(grain, 0.5 + 0.8 * (beds + cracks - 1.0), steep);
      bent = bent * 4.0 + 0.9 * (grain.xyz - 0.5);
    }
    sum += vec4(grain.rgb * 2.0 - 1.0, grain.a - 0.5) * (1.0 - smoothstep(2.5, 4.0, smaller));
  }
  return sum;
}`;

export function createGrain(gl: WebGL2RenderingContext) {
  const program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [square, blockShader]);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.texStorage3D(gl.TEXTURE_3D, Math.log2(PIXELS) + 1, gl.RGBA8, PIXELS, PIXELS, PIXELS);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.viewport(0, 0, PIXELS, PIXELS);
  gl.colorMask(true, true, true, true);
  for (let layer = 0; layer < PIXELS; layer++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer);
    drawSquare(gl, program, { u_layer: (layer + 0.5) / PIXELS });
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.generateMipmap(gl.TEXTURE_3D);
  gl.bindTexture(gl.TEXTURE_3D, null);
  gl.deleteFramebuffer(target);
  gl.deleteProgram(program.program);
  return texture;
}

/** Where the patterns are, computed in double precision. */
export const grainUniforms = (origin: readonly number[], grain: WebGLTexture) => ({
  u_grain: grain, u_grainPlaces: PATTERNS.flatMap((pattern) => origin.map((place) => (place * pattern) % 1)),
});
