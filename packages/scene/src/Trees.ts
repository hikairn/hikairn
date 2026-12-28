import * as twgl from "twgl.js";
import type { Picture } from "./pictures.ts";
import { createProgram } from "./programs.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { CELLS, FAR, THINNING, treeFragmentShader, treeShadeShader, treeVertexShader } from "./treeShaders.ts";
import { squaresInView, type View } from "./view.ts";

/** Woods are drawn by squares of this many cells, so that only those in view cost anything. */
const PLOT = 32;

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
    this.program = createProgram(gl, [treeVertexShader, treeFragmentShader]);
    this.shade = createSquareProgram(gl, treeShadeShader);
    this.vertices = gl.createVertexArray();
  }

  /** Asks for the picture the first time that a tree could be seen, then calls back. */
  private async load(ready: () => void) {
    if (this.wanted) return;
    this.wanted = true;
    const file = await fetch(new URL("./trees.webp", import.meta.url));
    const picture = await createImageBitmap(await file.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const { gl } = this;
    this.picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    picture.close();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Any smaller, and trees would mix with their neighbours in the picture.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 5);
    gl.bindTexture(gl.TEXTURE_2D, null);
    ready();
  }

  /** Whether some are close enough to be seen. In a tilted view, the ground at the bottom of the screen is much closer than the centre. */
  standing({ uniforms: { u_reach, u_metres, u_round } }: View, ready: () => void) {
    const close = u_round === 0 && u_reach * u_metres < 2.5 * FAR;
    if (close) this.load(ready).catch(() => (this.wanted = false));
    return close && this.picture !== null;
  }

  /** Draws over a picture, from a copy of its colours and depths. */
  draw(view: View, ground: object, { colours, depths }: Picture, depthRange: number) {
    const { gl } = this;
    const { uniforms } = view;
    const [x, y, z] = uniforms.u_eyeFlat;
    const seen = { ...ground, ...uniforms, u_colours: colours, u_depths: depths, u_depthRange: depthRange };
    drawSquare(gl, this.shade, seen);
    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.vertices);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    twgl.setUniforms(this.program, { ...seen, u_trees: this.picture, u_eye: [x, y, z * uniforms.u_metres] });
    for (const { first, away } of this.plots(view)) {
      const step = away > THINNING ? 2 : 1;
      const across = PLOT / step;
      twgl.setUniforms(this.program, { u_first: first, u_step: step, u_across: across });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, across * across);
    }
    gl.bindVertexArray(null);
  }

  /** Squares of cells that the view may show, with their distance in metres. */
  private plots(view: View) {
    return squaresInView(view, PLOT / CELLS, FAR).map(({ corner, away }) => ({ first: corner.map((place, axis) => place * PLOT - Math.floor(view.origin[axis] * CELLS)), away }));
  }
}
