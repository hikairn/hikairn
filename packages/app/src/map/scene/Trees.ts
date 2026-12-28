import * as twgl from "twgl.js";
import { groundData } from "../../data/ground.ts";
import type { Picture } from "./pictures.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { CELLS, FAR, THINNING, treeFragmentShader, treeShadeShader, treeVertexShader } from "./treeShaders.ts";
import type { View } from "./view.ts";

/** Woods are drawn by squares of this many cells, so that only those in view cost anything. */
const PLOT = 32;
/** Metres above and below the centre of the view between which the ground may be. */
const RELIEF = 1500;

/** How much the view looks down, from 0 at the horizon to 1 at its feet, once every tree stands and when none does. */
const TILTED = 0.77;
const FROM_ABOVE = 0.94;

/** Woods in relief close to the eye. They are drawn on the map before it is lit, and get the same light as the ground. */
export class Trees {
  private gl: WebGL2RenderingContext;
  private program: twgl.ProgramInfo;
  private shade: twgl.ProgramInfo;
  private vertices: WebGLVertexArrayObject;
  private picture: WebGLTexture | null = null;
  private wanted = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [treeVertexShader, treeFragmentShader]);
    this.shade = createSquareProgram(gl, treeShadeShader);
    this.vertices = gl.createVertexArray();
  }

  /** Asks for the picture the first time that a tree could be seen, then calls back. */
  private async load(ready: () => void) {
    if (this.wanted) return;
    this.wanted = true;
    const { width, height, data } = (await groundData.picture(new URL("./trees.webp", import.meta.url).href))!;
    const { gl } = this;
    this.picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Any smaller, and trees would mix with their neighbours in the picture.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 5);
    gl.bindTexture(gl.TEXTURE_2D, null);
    ready();
  }

  /**
   * How much of them shows. From above, crowns are all alike and a wood is an even surface, which the map itself shows best.
   * They rise as the view tilts, all together.
   */
  standing({ uniforms: { u_reach, u_metres, u_round, u_rays } }: View, ready: () => void) {
    const close = u_round === 0 && u_reach * u_metres < FAR;
    if (close) this.load(ready).catch(() => (this.wanted = false));
    const flat = Math.min(1, Math.max(0, (-u_rays[8] - TILTED) / (FROM_ABOVE - TILTED)));
    return close && this.picture ? 1 - flat * flat * (3 - 2 * flat) : 0;
  }

  /** Draws over a picture, from a copy of its colours and depths. */
  draw({ origin, uniforms }: View, ground: object, { colours, depths }: Picture, depthRange: number, standing: number) {
    const { gl } = this;
    const [x, y, z] = uniforms.u_eyeFlat;
    const seen = { ...ground, ...uniforms, u_colours: colours, u_depths: depths, u_depthRange: depthRange, u_standing: standing };
    drawSquare(gl, this.shade, seen);
    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.vertices);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    twgl.setUniforms(this.program, { ...seen, u_trees: this.picture, u_eye: [x, y, z * uniforms.u_metres] });
    // From the furthest to the closest, so that the edges of leaves blend with what is behind.
    for (const { first, away, middle } of this.plots(origin, uniforms)) {
      const step = away > THINNING ? 2 : 1;
      const across = PLOT / step;
      const towards = middle.map((place) => (place < 0 ? step : -step));
      const start = first.map((from, axis) => (towards[axis] > 0 ? from : from + PLOT - step));
      const [column, row] = [[towards[0], 0], [0, towards[1]]];
      const sideways = Math.abs(middle[0]) > Math.abs(middle[1]);
      twgl.setUniforms(this.program, { u_first: start, u_along: sideways ? row : column, u_down: sideways ? column : row, u_across: across });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, across * across);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Squares of cells that the view may show, the furthest first. Their middle is counted from the eye. */
  private plots(origin: readonly number[], { u_toFlat: matrix, u_eyeFlat: [x, y], u_metres: metres, u_groundHeight: height }: View["uniforms"]) {
    // Sides of what the screen shows, as planes: a place is inside when the result is positive.
    const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([axis, sign]) => {
      const plane = [0, 4, 8, 12].map((i) => matrix[i + 3] + sign * matrix[i + axis]);
      const size = Math.hypot(...plane.slice(0, 3));
      return plane.map((value) => value / size);
    });
    const size = PLOT / CELLS;
    const radius = (size * Math.SQRT1_2 + 30 / metres);
    const [column, row] = [x, y].map((place, axis) => Math.floor((origin[axis] + place) / size));
    const reach = Math.ceil(FAR / metres / size);
    const plots: { first: number[]; middle: number[]; away: number }[] = [];
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const corner = [column + i, row + j];
        const [east, south] = corner.map((place, axis) => (place + 0.5) * size - origin[axis]);
        const middle = [east - x, south - y];
        const away = Math.max(Math.hypot(...middle) - radius, 0) * metres;
        const hidden = away > FAR || sides.some(([a, b, c, d]) => [-RELIEF, RELIEF].every((rise) => a * east + b * south + (c * (height + rise)) / metres + d < -radius));
        if (!hidden) plots.push({ first: corner.map((place, axis) => place * PLOT - Math.floor(origin[axis] * CELLS)), middle, away });
      }
    }
    return plots.sort((a, b) => b.away - a.away);
  }

  delete() {
    this.gl.deleteTexture(this.picture);
    this.gl.deleteVertexArray(this.vertices);
    for (const { program } of [this.program, this.shade]) this.gl.deleteProgram(program);
  }
}
