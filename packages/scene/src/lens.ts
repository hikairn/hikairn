import type { ProgramInfo } from "twgl.js";
import { createTable, deleteTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** The light that a lens spreads is worked out on a smaller picture, then on ever smaller ones. */
const COARSER = 4;
const LEVELS = 6;

const smallerShader = `#version 300 es
precision highp float;
in vec2 v_place;
uniform sampler2D u_lit;
out vec4 light;
void main() {
  vec2 pixel = 1.0 / vec2(textureSize(u_lit, 0));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) sum += pow(max(textureLod(u_lit, v_place + vec2(i % 2 * 2 - 1, i / 2 * 2 - 1) * pixel, 0.0).rgb, 0.0), vec3(2.2));
  light = vec4(sum / 4.0, 1.0);
}`;

/** An eye or a camera spreads a little of the light it gets. A bright sky then glows over the ridges in front of it. */
export const lensShader = `
uniform sampler2D u_spread;
/** Share of the light that is spread. */
uniform float u_spreading;

/** Smooth even where a pixel of the small picture covers many of the screen: a cubic filter in four readings. */
vec3 softAt(vec2 place, float level) {
  vec2 size = vec2(textureSize(u_spread, int(level)));
  vec2 at = place * size - 0.5;
  vec2 part = fract(at);
  vec2 rest = 1.0 - part;
  vec2 first = rest * rest * rest / 6.0;
  vec2 second = (4.0 - 6.0 * part * part + 3.0 * part * part * part) / 6.0;
  vec2 last = part * part * part / 6.0;
  vec2 left = first + second;
  vec4 places = (vec4(at - part - 0.5 + second / left, at - part + 1.5 + last / (1.0 - left))) / size.xyxy;
  return mix(
    mix(textureLod(u_spread, places.zw, level).rgb, textureLod(u_spread, places.xw, level).rgb, left.x),
    mix(textureLod(u_spread, places.zy, level).rgb, textureLod(u_spread, places.xy, level).rgb, left.x), left.y);
}

vec3 throughLens(vec3 colour, vec2 place) {
  if (u_spreading == 0.0) return colour;
  vec3 spread = vec3(0.0);
  for (int level = 1; level < ${LEVELS}; level++) spread += softAt(place, float(level)) / ${(LEVELS - 1).toFixed(1)};
  return pow(mix(pow(max(colour, 0.0), vec3(2.2)), spread, u_spreading), vec3(1.0 / 2.2));
}`;

const SPREADING = 0.1;

export class Lens {
  private gl: WebGL2RenderingContext;
  private smaller: ProgramInfo;
  private table?: Table;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.smaller = createSquareProgram(gl, smallerShader);
  }

  resize(width: number, height: number) {
    if (this.table) deleteTable(this.gl, this.table);
    this.table = createTable(this.gl, [Math.ceil(width / COARSER), Math.ceil(height / COARSER)], LEVELS);
  }

  /** Spreads the light of a finished picture, and gives what shaders need to add it. */
  look(lit: WebGLTexture, realistic: boolean) {
    const { gl } = this;
    const table = this.table!;
    if (realistic) {
      fillTable(gl, table, this.smaller, { u_lit: lit });
      gl.bindTexture(gl.TEXTURE_2D, table.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    return { u_spread: table.texture, u_spreading: realistic ? SPREADING : 0 };
  }
}
