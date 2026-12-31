import type { ProgramInfo } from "twgl.js";
import type { Pieces, Placed } from "./Pieces.ts";
import { receivingShader } from "./shadeShaders.ts";
import { createSquareProgram, drawSquare } from "./square.ts";

/**
 * Works out the light that each piece of ground gets, once per place and per time, so that it stays
 * the same when the camera moves.
 */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  private received: ProgramInfo;
  private done = 0;

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.received = createSquareProgram(gl, receivingShader);
  }

  /**
   * Lights a piece for a time, or for the usual morning, with what the shaders need to read the
   * ground around it.
   */
  light(piece: Placed, moment: number | null, uniforms: object) {
    const { gl, pieces } = this;
    pieces.aim(piece.layer);
    // Relative to the piece itself, as positions in the whole world are too large for the graphics
    // card.
    drawSquare(gl, this.received, { ...uniforms, u_tile: [0, 0, 1 / 2 ** piece.zoom] });
    pieces.shrink(pieces.lights, piece.layer);
    piece.lit = { moment, at: ++this.done };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
