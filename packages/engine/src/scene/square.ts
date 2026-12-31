import * as twgl from "twgl.js";
import { createProgram } from "./programs.ts";

/** Covers the whole target with one square. */
const square = `#version 300 es
out vec2 v_place;
void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
  v_place = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** A shader that fills its target with one square. */
export const createSquareProgram = (gl: WebGL2RenderingContext, shader: string) =>
  createProgram(gl, [square, shader]);

const empty = new WeakMap<WebGL2RenderingContext, WebGLVertexArrayObject>();
/**
 * For a shader that works out its corners from their number. They read nothing, and those of the
 * map must stay as they are.
 */
export function withoutCorners(gl: WebGL2RenderingContext) {
  const vertices = empty.get(gl) ?? gl.createVertexArray();
  empty.set(gl, vertices);
  return vertices;
}

/**
 * Fills the current target with a shader, without any test, in place of what is there or blended
 * with it. What comes after it writes every color.
 */
export function drawSquare(
  gl: WebGL2RenderingContext,
  program: twgl.ProgramInfo,
  uniforms: object,
  blended = false,
) {
  gl.useProgram(program.program);
  gl.bindVertexArray(withoutCorners(gl));
  for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST])
    gl.disable(test);
  if (!blended) gl.disable(gl.BLEND);
  gl.depthMask(false);
  gl.colorMask(true, true, true, true);
  twgl.setUniforms(program, uniforms as Record<string, unknown>);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.depthMask(true);
  gl.bindVertexArray(null);
}
