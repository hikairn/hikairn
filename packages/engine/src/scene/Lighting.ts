import type { ProgramInfo } from "twgl.js";
import type { Pieces, Placed } from "./Pieces.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { AROUND_SIZE, aroundLightShader, receivingShader } from "./shadeShaders.ts";
import { createSquareProgram, drawSquare } from "./square.ts";

/** Works out the light that each piece of ground gets, once per place and per time, so that it stays the same when the camera moves. */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  /** What is around the piece that is being lit. */
  private surroundings: Table;
  private around: ProgramInfo;
  private received: ProgramInfo;
  private done = 0;

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.surroundings = createTable(gl, [AROUND_SIZE, AROUND_SIZE], { format: gl.RGBA32UI, filter: gl.NEAREST });
    this.around = createSquareProgram(gl, aroundLightShader);
    this.received = createSquareProgram(gl, receivingShader);
  }

  /** Lights a piece for a time, or for the usual morning, with what the shaders need to read the ground around it. */
  light(piece: Placed, moment: number | null, uniforms: object) {
    const { gl, pieces } = this;
    // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
    const all = { ...uniforms, u_tile: [0, 0, 1 / 2 ** piece.zoom] };
    fillTable(gl, this.surroundings, this.around, all);
    pieces.aim(piece.layer);
    drawSquare(gl, this.received, { ...all, u_around: this.surroundings.texture });
    pieces.shrink(pieces.lights, piece.layer);
    piece.lit = { moment, at: ++this.done };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
