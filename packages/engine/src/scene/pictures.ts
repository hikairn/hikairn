import type * as twgl from "twgl.js";
import { drawSquare } from "./square.ts";

function createTexture(gl: WebGL2RenderingContext, format: number, [width, height]: readonly [number, number], filter: number, levels = 1, wrap: number = gl.CLAMP_TO_EDGE) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
  for (const setting of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, setting, filter);
  if (levels > 1) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const setting of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, setting, wrap);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

/** Where to draw, with its size in pixels. The screen has no framebuffer. */
export interface Target {
  framebuffer: WebGLFramebuffer | null;
  size: readonly [width: number, height: number];
}

/** Draws what follows into a target. WebGL would otherwise keep the size of the one before. */
function aimAt(gl: WebGL2RenderingContext, { framebuffer, size }: Target) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.viewport(0, 0, ...size);
}

/** Values worked out by a shader for others to read, finer than colours. */
export interface Table extends Target {
  texture: WebGLTexture;
  /** How many sizes it has, each a mean of the one before. */
  levels: number;
}

export function createTable(gl: WebGL2RenderingContext, size: Table["size"], { format = gl.RGBA16F as number, filter = gl.LINEAR as number, levels = 1, wrap = gl.CLAMP_TO_EDGE as number } = {}): Table {
  const [framebuffer, texture] = [gl.createFramebuffer(), createTexture(gl, format, size, filter, levels, wrap)];
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { framebuffer, texture, size, levels };
}

export function fillTable(gl: WebGL2RenderingContext, table: Table, program: twgl.ProgramInfo, uniforms: object) {
  aimAt(gl, table);
  drawSquare(gl, program, uniforms);
  if (table.levels === 1) return;
  gl.bindTexture(gl.TEXTURE_2D, table.texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

/** A row of whole numbers, four by four, as long as needed. */
export function createList(gl: WebGL2RenderingContext) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  fillList(gl, texture, new Int32Array(4));
  return texture;
}

export function fillList(gl: WebGL2RenderingContext, texture: WebGLTexture, numbers: Int32Array) {
  for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32I, numbers.length / 4, 1, 0, gl.RGBA_INTEGER, gl.INT, numbers);
  gl.bindTexture(gl.TEXTURE_2D, null);
}
