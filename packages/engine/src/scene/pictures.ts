import type * as twgl from "twgl.js";
import { drawSquare } from "./square.ts";

/** Most pixels read in a row for what is seen from the side, which stays sharp that way. */
const SHARPNESS = 8;

interface Settings {
  format: number;
  filter?: number;
  wrap?: number;
  /** How many sizes it has, each a mean of the one before. */
  levels?: number;
  /** How many pictures it holds, for a stack of them. */
  layers?: number;
}

export function createTexture(gl: WebGL2RenderingContext, [width, height]: readonly [number, number], { format, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, levels = 1, layers }: Settings) {
  const target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const texture = gl.createTexture();
  gl.bindTexture(target, texture);
  if (layers) gl.texStorage3D(target, levels, format, width, height, layers);
  else gl.texStorage2D(target, levels, format, width, height);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, side, wrap);
  const sharp = levels > 1 && gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) gl.texParameteri(target, sharp.TEXTURE_MAX_ANISOTROPY_EXT, SHARPNESS);
  gl.bindTexture(target, null);
  return texture;
}

/** Sends the next pixels as they are, neither turned over nor multiplied by their opacity. MapLibre leaves its own choice. */
export function sendAsIs(gl: WebGL2RenderingContext) {
  for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}

/** Puts the pixels of a square picture in its place among those of a stack. */
export function sendLayer(gl: WebGL2RenderingContext, stack: WebGLTexture, layer: number, size: number, format: number, content: Float32Array | Uint8Array) {
  sendAsIs(gl);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, size, size, 1, format, content instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE, content);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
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

/** Values worked out by a shader for others to read, finer than colors. */
export interface Table extends Target {
  texture: WebGLTexture;
  levels: number;
}

export function createTable(gl: WebGL2RenderingContext, size: Table["size"], settings: Partial<Settings> = {}): Table {
  const [framebuffer, texture] = [gl.createFramebuffer(), createTexture(gl, size, { format: gl.RGBA16F, ...settings })];
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { framebuffer, texture, size, levels: settings.levels ?? 1 };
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
  sendAsIs(gl);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32I, numbers.length / 4, 1, 0, gl.RGBA_INTEGER, gl.INT, numbers);
  gl.bindTexture(gl.TEXTURE_2D, null);
}
