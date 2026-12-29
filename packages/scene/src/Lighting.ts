import type { ProgramInfo } from "twgl.js";
import { LEVELS } from "./groundShaders.ts";
import type { Piece, Pieces } from "./Pieces.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { AROUND_SIZE, aroundLightShader, receivedShader } from "./shadeShaders.ts";
import { createSquareProgram, drawSquare } from "./square.ts";

/** Levels above its own that a piece waits for. Mountains further away seldom change its light, and then it is lit again. */
const WAITED = 3;

interface Task {
  /** Whether the graphics card does not keep up. */
  late: boolean;
  /** Whether to light one piece only. */
  sparing: boolean;
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  /** Whether the view shows the light of a piece. */
  reads: (piece: Piece) => boolean;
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
  /** What is known around each piece, as long as nothing changes. */
  private known = { state: "", around: new Map<Piece, ReturnType<Lighting["count"]>>() };

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.surroundings = createTable(gl, [AROUND_SIZE, AROUND_SIZE], { format: gl.RGBA32UI, filter: gl.NEAREST });
    this.around = createSquareProgram(gl, aroundLightShader);
    this.received = createSquareProgram(gl, receivedShader);
  }

  /**
   * How much relief is known around a piece, at its own level and at the coarser ones, where its light looks further, and whether more is on
   * its way.
   */
  private count({ zoom, x, y }: Piece, finest: number) {
    let count = 0;
    let coming = false;
    for (let level = zoom; level > finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const piece = this.pieces.at(level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3));
        count += Number(piece?.known ?? false);
        coming ||= zoom - level <= WAITED && piece?.asked === false;
      }
    }
    return { count, coming };
  }

  private aroundOf(piece: Piece, finest: number) {
    const state = `${this.pieces.version}/${finest}`;
    if (this.known.state !== state) this.known = { state, around: new Map() };
    const { around } = this.known;
    if (!around.has(piece)) around.set(piece, this.count(piece, finest));
    return around.get(piece)!;
  }

  /**
   * Lights some pieces: those that the view shows before the others, then those without any light, the finest first, then the oldest. Each one
   * waits for all that is around it, so it is lit once and for good. Says how many of those that the view shows were lit, and what is left.
   */
  work({ late, sparing, finest, moment, reads, uniforms }: Task) {
    const { gl, pieces } = this;
    const queue = pieces.all.filter(({ known, zoom }) => known && zoom <= finest && zoom > finest - LEVELS).filter((piece) => {
      const { count, coming } = this.aroundOf(piece, finest);
      return piece.lit ? piece.lit.moment !== moment || (piece.lit.count < count && !coming) : !coming;
    }).map((piece) => ({ piece, seen: reads(piece) }))
      .sort((a, b) => Number(b.seen) - Number(a.seen) || (a.piece.lit?.at ?? 0) - (b.piece.lit?.at ?? 0) || b.piece.zoom - a.piece.zoom);
    // Twice what was done last as long as the card keeps up, and half as much when it is late. So it suits any card and any screen.
    this.share = Math.min(Math.max(late ? this.share / 2 : 2 * this.share, 1), Math.max(queue.length, 1));
    const now = queue.splice(0, sparing ? 1 : Math.round(this.share));
    this.pictures++;
    for (const { piece } of now) {
      const size = 1 / 2 ** piece.zoom;
      // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
      const all = { ...uniforms(piece), u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom };
      fillTable(gl, this.surroundings, this.around, all);
      pieces.aim(piece, pieces.lights);
      drawSquare(gl, this.received, { ...all, u_around: this.surroundings.texture });
      pieces.shrink(piece);
      piece.lit = { count: this.aroundOf(piece, finest).count, moment, at: this.pictures };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { shown: now.filter(({ seen }) => seen).length, left: queue.length, leftInSight: queue.filter(({ seen }) => seen).length };
  }
}
