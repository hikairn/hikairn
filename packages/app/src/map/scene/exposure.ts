import type { ProgramInfo } from "twgl.js";
import { createTable, deleteTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** Brightness that photos are exposed for, chosen beside real pictures of the same places. */
const USUAL = 0.24;
/** Share of the difference with the usual brightness that is made up for. All of it would make snow as dark as a wood. */
const ADAPTATION = 0.5;
/** Weakest and strongest exposures. Shade is hardly made up for, or it would look like daylight. */
const RANGE = [0.5, 1.15];
/** Time to get most of the way to another exposure, in milliseconds. */
const PACE = 700;
/** Time between two measures, in milliseconds. */
const EVERY = 100;

/** Keeps the brightness of the ground beside its colours, as a square root, which is close to what the eye sees. Zero is the sky, which does not count. */
export const brightnessShader = `
float written(vec3 light) { return clamp(0.5 * sqrt(max(dot(light, vec3(0.21, 0.72, 0.07)), 0.0)), 1.0 / 255.0, 1.0); }`;

/** Average brightness of the ground on the screen, then how much ground there is. */
const averageShader = `#version 300 es
precision highp float;
uniform sampler2D u_lit;
out vec4 average;
void main() {
  const ivec2 POINTS = ivec2(48, 27);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < POINTS.x * POINTS.y; i++) {
    float written = textureLod(u_lit, (vec2(i % POINTS.x, i / POINTS.x) + 0.5) / vec2(POINTS), 0.0).a;
    sum += vec2(written, 1.0) * step(0.5 / 255.0, written);
  }
  float mean = 2.0 * sum.x / max(sum.y, 1.0);
  average = vec4(mean * mean, sum.y / float(POINTS.x * POINTS.y), 0.0, 1.0);
}`;

/** Exposes the picture like a camera: less for snow and pale rock, longer for woods and shade. It follows the scene slowly. */
export class Exposure {
  private gl: WebGL2RenderingContext;
  private program: ProgramInfo;
  private table: Table;
  private buffer: WebGLBuffer;
  /** Set while the graphics card works out an average. Waiting for it would stop the page. */
  private pending: WebGLSync | null = null;
  private average: number | null = null;
  private current: number | null = null;
  private at = 0;
  private measured = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createSquareProgram(gl, averageShader);
    this.table = createTable(gl, [1, 1]);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  }

  /** Exposure of the next picture, 1 being the one of the usual brightness, and whether it is still changing. A pale map asks for more light than photos, and a dark one for less. `share` is how much of this applies. */
  follow(asked: number, share: number, now: number) {
    this.receive();
    if (this.average === null) return { exposure: 1, changing: false };
    const wanted = Math.min(RANGE[1], Math.max(RANGE[0], ((USUAL * asked) / this.average) ** ADAPTATION)) ** share;
    const kept = this.current === null ? 0 : Math.exp((this.at - now) / PACE);
    this.current = wanted * ((this.current ?? 1) / wanted) ** kept;
    this.at = now;
    return { exposure: this.current, changing: Math.abs(Math.log(this.current / wanted)) > 0.005 };
  }

  /** Looks at a finished picture. */
  measure(lit: WebGLTexture, now: number) {
    if (this.pending || now - this.measured < EVERY) return;
    this.measured = now;
    const { gl } = this;
    fillTable(gl, this.table, this.program, { u_lit: lit });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.table.framebuffer);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }

  private receive() {
    const { gl, pending } = this;
    if (!pending || gl.getSyncParameter(pending, gl.SYNC_STATUS) !== gl.SIGNALED) return;
    const pixel = new Float32Array(4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixel);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteSync(pending);
    this.pending = null;
    if (pixel[1] > 0.05) this.average = pixel[0];
  }

  delete() {
    deleteTable(this.gl, this.table);
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteSync(this.pending);
    this.gl.deleteProgram(this.program.program);
  }
}
