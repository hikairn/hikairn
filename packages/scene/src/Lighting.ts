import type { ProgramInfo } from "twgl.js";
import { LEVELS } from "./groundShaders.ts";
import type { Piece, Pieces, Stack } from "./Pieces.ts";
import { aroundLightShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { createSquareProgram, drawSquare, type Mask } from "./square.ts";

/** Shadows, view of the sky, and light from all around. */
export type Work = "shadow" | "sky" | "around";

interface Task {
  moving: boolean;
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  /** Whether the view shows the light of a piece. */
  reads: (piece: Piece) => boolean;
  /** What the shaders need to read the ground around a place of the world. */
  uniforms: (origin: readonly [number, number]) => object;
}

/** Pictures after which all that the view shows is up to date, at most, however slow the graphics card: while the map moves, then at rest. */
const [MOVING, STILL] = [30, 8];

/** Works out the light that each piece of ground gets, once per place, so that it stays the same when the camera moves. */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  /** How each kind of light is drawn, where, and the time that it takes compared to the others. */
  private works: Record<Work, { program: ProgramInfo; stack: Stack; mask?: Mask; cost: number }>;
  /** How much is worked out in a picture, and what tells that the graphics card is done with each of the last ones. */
  private share = 0;
  private pictures = 0;
  /** The least to work out in a picture, until all that the view shows is up to date. */
  private due = 0;
  private done: WebGLSync[] = [];
  /** What is known around each piece, as long as nothing changes. */
  private known = { state: "", around: new Map<Piece, ReturnType<Lighting["count"]>>() };

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.works = {
      shadow: { program: createSquareProgram(gl, shadowShader), stack: pieces.lights, mask: [true, false, false, false], cost: 2 },
      sky: { program: createSquareProgram(gl, opennessShader), stack: pieces.lights, mask: [false, true, true, true], cost: 3 },
      around: { program: createSquareProgram(gl, aroundLightShader), stack: pieces.around, cost: 1 },
    };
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
        coming ||= piece?.asked === false;
      }
    }
    return { count, coming };
  }

  private around(piece: Piece, finest: number) {
    const state = `${this.pieces.version}/${finest}`;
    if (this.known.state !== state) this.known = { state, around: new Map() };
    const { around } = this.known;
    if (!around.has(piece)) around.set(piece, this.count(piece, finest));
    return around.get(piece)!;
  }

  /**
   * How much to work out in this picture: twice what was done last as long as the graphics card keeps up, and half as much when it is two
   * pictures late, as it is always one behind when it works well. So it suits any card and any screen.
   */
  private follow() {
    const { gl } = this;
    const last = this.done.length > 1 ? this.done.shift()! : null;
    const late = last && gl.getSyncParameter(last, gl.SYNC_STATUS) !== gl.SIGNALED;
    this.share = late ? this.share / 2 : 2 * this.share + 1;
    gl.deleteSync(last);
    return this.share;
  }

  /**
   * Works out some pieces at each picture, those on the screen before the others: those without any light, the finest first, with what is
   * known so far, then once more when all that is around them is there or when the time changes, the oldest first. What slopes send to each
   * other comes last, as it reads their light. Says whether there was anything to do.
   */
  work({ moving, finest, moment, reads, uniforms }: Task) {
    const { gl, pieces } = this;
    const shown = pieces.all
      .filter(({ known, zoom }) => known && zoom <= finest && zoom > finest - LEVELS)
      .map((piece) => ({ piece, ...this.around(piece, finest), seen: reads(piece) }))
      .sort((a, b) => b.piece.zoom - a.piece.zoom);
    // The sky is as open at any time.
    const moments = { shadow: moment, sky: null, around: moment };
    const waiting = (work: Work) => shown
      .map((one) => ({ ...one, work, before: one.piece.lit[work] }))
      .filter(({ before, count, coming }) => before?.moment !== moments[work] || (before.count < count && !coming));
    // A piece shows once its view of the sky is known, so its shadows come first.
    const direct = [...waiting("shadow"), ...waiting("sky")];
    const again = direct.filter(({ before }) => before).sort((a, b) => a.before!.at - b.before!.at);
    const inOrder = [...direct.filter(({ before }) => !before), ...again, ...waiting("around")];
    const queue = [...inOrder.filter(({ seen }) => seen), ...inOrder.filter(({ seen }) => !seen)];
    if (!queue.some(({ seen }) => seen)) this.due = 0;
    if (!queue.length) return false;

    this.pictures++;
    const costOf = (some: typeof queue) => some.reduce((sum, { work }) => sum + this.works[work].cost, 0);
    this.due = Math.max(this.due, costOf(queue.filter(({ seen }) => seen)) / (moving ? MOVING : STILL));
    let left = Math.max(this.follow(), this.due);
    for (const { work, piece, count } of queue) {
      const { program, stack, mask, cost } = this.works[work];
      const size = 1 / 2 ** piece.zoom;
      pieces.aim(piece, stack);
      // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
      drawSquare(gl, program, { ...uniforms([piece.x * size, piece.y * size]), u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom }, mask);
      piece.lit[work] = { count, moment: moments[work], at: this.pictures };
      left -= cost;
      if (left <= 0) break;
    }
    this.share = Math.max(this.share - Math.max(left, 0), 0);
    this.done.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
}
