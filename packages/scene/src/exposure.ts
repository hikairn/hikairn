import type { ProgramInfo } from "twgl.js";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** Share of the difference with the usual brightness that is made up for. All of it would make snow as dark as a wood. */
const ADAPTATION = 0.5;
/** Weakest and strongest exposures. Shade is hardly made up for, or it would look like daylight. */
const RANGE = [0.45, 1.35];
/** Time to get most of the way to another exposure, in milliseconds. */
const PACE = 700;
/** Time after which nobody sees it change any more. */
export const ADAPTED = 3 * PACE;

/** Points of the screen that are looked at, across and down. Each picture smaller is half as wide, down to a single point. */
const POINTS = [64, 32] as const;
const SMALLEST = Math.log2(Math.max(...POINTS));

/** Keeps the brightness of the ground beside its colours, as a square root, which is close to what the eye sees. Zero is the sky, which does not count. */
export const brightnessShader = `
float written(vec3 light) { return clamp(0.5 * sqrt(max(dot(light, vec3(0.21, 0.72, 0.07)), 0.0)), 1.0 / 255.0, 1.0); }`;

/** Brightness of the ground at a point of the screen, then whether there is some. */
const pointsShader = `#version 300 es
precision highp float;
in vec2 v_place;
uniform sampler2D u_lit;
out vec4 point;
void main() {
  float written = textureLod(u_lit, v_place, 0.0).a;
  point = vec4(written, 1.0, 0.0, 1.0) * step(0.5 / 255.0, written);
}`;

/** Goes from an exposure to the one that suits the mean of these points. */
const followShader = `#version 300 es
precision highp float;
uniform sampler2D u_points;
uniform highp sampler2D u_before;
/** Usual brightness of the ground, and its exposure. */
uniform float u_brightness;
uniform float u_usual;
/** How much the exposure follows the scene, and how much is left of the one before. */
uniform float u_share;
uniform float u_kept;
out vec4 exposure;
void main() {
  float before = texelFetch(u_before, ivec2(0), 0).r;
  // Nothing comes before the first picture.
  if (before == 0.0) before = u_usual;
  vec2 mean = texelFetch(u_points, ivec2(0), ${SMALLEST}).rg;
  float seen = 2.0 * mean.x / max(mean.y, 0.001);
  float suits = clamp(pow(u_brightness / max(seen * seen, 1e-6), ${ADAPTATION}), ${RANGE[0]}, ${RANGE[1]});
  // A view of the sky alone gives nothing to follow.
  float wanted = mean.y > 0.05 || u_share == 0.0 ? u_usual * pow(suits, u_share) : before;
  exposure = vec4(wanted * pow(before / wanted, u_kept));
}`;

/**
 * Exposes the picture like a camera: less for snow and pale rock, longer for woods and shade. It follows the scene slowly. All of it stays
 * on the graphics card, as the page would stop to read a single number back.
 */
export class Exposure {
  private gl: WebGL2RenderingContext;
  private look: ProgramInfo;
  private adapt: ProgramInfo;
  private points: Table;
  /** The exposure, then the one before. */
  private tables: Table[];
  private at = -Infinity;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.look = createSquareProgram(gl, pointsShader);
    this.adapt = createSquareProgram(gl, followShader);
    this.points = createTable(gl, POINTS, SMALLEST + 1);
    this.tables = [0, 1].map(() => createTable(gl, [1, 1], 1, true));
  }

  /** Exposes the next picture from the one before it. `share` is how much it follows the scene. */
  follow(lit: WebGLTexture, { brightness, exposed }: { brightness: number; exposed: number }, share: number, now: number) {
    const { gl, points } = this;
    if (share) {
      fillTable(gl, points, this.look, { u_lit: lit });
      gl.bindTexture(gl.TEXTURE_2D, points.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    const [next, before] = this.tables.reverse();
    fillTable(gl, next, this.adapt, {
      u_points: points.texture, u_before: before.texture, u_brightness: brightness, u_usual: exposed, u_share: share, u_kept: Math.exp((this.at - now) / PACE),
    });
    this.at = now;
    return { u_exposures: next.texture };
  }
}
