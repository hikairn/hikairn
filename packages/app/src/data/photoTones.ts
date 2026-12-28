import * as twgl from "twgl.js";

const square = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 0.0, 1.0); }`;

/** Makes each colour lighter or darker, and leaves black and white as they are. Gains belong to the middle of their cell, and are even in between. */
const shader = `#version 300 es
precision highp float;
uniform sampler2D u_pictures;
uniform highp sampler2D u_gains;
out vec4 colour;
void main() {
  ivec2 size = textureSize(u_pictures, 0);
  ivec2 pixel = ivec2(gl_FragCoord.x, float(size.y) - gl_FragCoord.y);
  vec3 own = texelFetch(u_pictures, pixel, 0).rgb;
  vec2 last = vec2(textureSize(u_gains, 0) - 1);
  vec2 place = clamp((vec2(pixel) + 0.5) / vec2(size) * (last + 1.0) - 0.5, vec2(0.0), last);
  ivec2 cell = ivec2(min(floor(place), last - 1.0));
  vec2 part = place - vec2(cell);
  vec3 top = mix(texelFetch(u_gains, cell, 0).rgb, texelFetch(u_gains, cell + ivec2(1, 0), 0).rgb, part.x);
  vec3 bottom = mix(texelFetch(u_gains, cell + ivec2(0, 1), 0).rgb, texelFetch(u_gains, cell + 1, 0).rgb, part.x);
  vec3 gain = mix(top, bottom, part.y);
  colour = vec4(gain * own / (1.0 + (gain - 1.0) * own), 1.0);
}`;

/** Joins four pictures into a photo and changes their tones, on the graphics card. */
export function createPainter(size: number) {
  const canvas = new OffscreenCanvas(size, size);
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false })!;
  const program = twgl.createProgramInfo(gl, [square, shader]);
  const exact = { min: gl.NEAREST, mag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE };
  const pictures = twgl.createTexture(gl, { ...exact, width: size, height: size });
  const gains = twgl.createTexture(gl, { ...exact, width: 1, height: 1, internalFormat: gl.RGB32F });
  gl.useProgram(program.program);

  /** Draws four pictures, by rows, with the gains of three colours in each cell of a grid. */
  return (parts: (ImageBitmap | null)[], values: Float32Array) => {
    const half = size / 2;
    gl.bindTexture(gl.TEXTURE_2D, pictures);
    parts.forEach((part, i) => {
      const place = [(i % 2) * half, (i >> 1) * half] as const;
      if (part) gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, gl.RGBA, gl.UNSIGNED_BYTE, part);
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, half, half, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(half * half * 4));
    });
    const across = Math.sqrt(values.length / 3);
    twgl.setTextureFromArray(gl, gains, values, { ...exact, width: across, height: across, internalFormat: gl.RGB32F });
    twgl.setUniforms(program, { u_pictures: pictures, u_gains: gains });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.transferToImageBitmap();
  };
}
