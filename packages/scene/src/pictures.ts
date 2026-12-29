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
export function aimAt(gl: WebGL2RenderingContext, { framebuffer, size }: Target) {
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

export function deleteTable(gl: WebGL2RenderingContext, { framebuffer, texture }: Table) {
  gl.deleteFramebuffer(framebuffer);
  gl.deleteTexture(texture);
}

/** A picture that shaders can draw into, then read. */
export interface Picture extends Target {
  colours: WebGLTexture;
  depths: WebGLTexture;
  /** Side that each building turns, and whether there is one, with the means of ever larger squares. */
  shapes?: WebGLTexture;
}

/** What a picture is made from: the map as it is drawn, then the same once it is lit. */
export interface Frame {
  /** What the map draws on the screen, with its depth. */
  drawn: Picture;
  /** The same once lit. */
  lit: Picture;
}

function createPicture(gl: WebGL2RenderingContext, width: number, height: number, format: number, shaped = false): Picture {
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const attach = (inside: number, attachment: number, filter: number, levels = 1) => {
    const texture = createTexture(gl, inside, [width, height], filter, levels);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, texture, 0);
    return texture;
  };
  if (shaped) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  return {
    framebuffer,
    size: [width, height],
    colours: attach(format, gl.COLOR_ATTACHMENT0, gl.LINEAR),
    ...(shaped && { shapes: attach(gl.RGBA8, gl.COLOR_ATTACHMENT1, gl.NEAREST, Math.floor(Math.log2(Math.max(width, height))) + 1) }),
    depths: attach(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT, gl.NEAREST),
  };
}

export const createFrame = (gl: WebGL2RenderingContext, width: number, height: number): Frame => ({
  drawn: createPicture(gl, width, height, gl.RGBA8, true),
  // Fine enough for the light of the sky and the sun together, and to keep the brightness of the ground beside its colours.
  lit: createPicture(gl, width, height, gl.RGBA16F),
});

export function deleteFrame(gl: WebGL2RenderingContext, { drawn, lit }: Frame) {
  for (const { framebuffer, colours, depths, shapes } of [drawn, lit]) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(colours);
    gl.deleteTexture(depths);
    if (shapes) gl.deleteTexture(shapes);
  }
}
