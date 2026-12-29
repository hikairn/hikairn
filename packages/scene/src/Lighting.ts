import type { ProgramInfo } from "twgl.js";
import type { Piece, Pieces } from "./Pieces.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { AROUND_SIZE, aroundLightShader, receivedShader } from "./shadeShaders.ts";
import { createSquareProgram, drawSquare } from "./square.ts";

interface Task {
  /** Whether the graphics card does not keep up. */
  late: boolean;
  /** Whether to light one piece only. */
  sparing: boolean;
  /** Pieces to light. */
  queue: Piece[];
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  /** What the shaders need to light a piece. */
  uniforms: (piece: Piece) => object;
}

/** Works out the light that each piece of ground gets, once per place and per time, so that it stays the same when the camera moves. */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  /** What is around the piece that is being lit. */
  private surroundings: Table;
  private around: ProgramInfo;
  private received: ProgramInfo;
  /** How many pieces are lit in a picture. */
  private share = 0;
  private pictures = 0;

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.surroundings = createTable(gl, [AROUND_SIZE, AROUND_SIZE], { format: gl.RGBA32UI, filter: gl.NEAREST });
    this.around = createSquareProgram(gl, aroundLightShader);
    this.received = createSquareProgram(gl, receivedShader);
  }

  /** Lights some pieces: those without any light first, then the oldest, and the finest among them. Says whether some are left. */
  work({ late, sparing, queue, finest, moment, uniforms }: Task) {
    const { gl, pieces } = this;
    queue.sort((a, b) => (a.lit?.at ?? 0) - (b.lit?.at ?? 0) || b.zoom - a.zoom);
    // Twice what was done last as long as the card keeps up, and half as much when it is late. So it suits any card and any screen.
    this.share = Math.min(Math.max(late ? this.share / 2 : 2 * this.share, 1), Math.max(queue.length, 1));
    const now = queue.splice(0, sparing ? 1 : Math.round(this.share));
    this.pictures++;
    for (const piece of now) {
      const size = 1 / 2 ** piece.zoom;
      // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
      const all = { ...uniforms(piece), u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom };
      fillTable(gl, this.surroundings, this.around, all);
      pieces.aim(piece, pieces.lights);
      drawSquare(gl, this.received, { ...all, u_around: this.surroundings.texture });
      pieces.shrink(piece);
      piece.lit = { moment, at: this.pictures };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return queue.length > 0;
  }
}
