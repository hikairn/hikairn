import type { ProgramInfo } from "twgl.js";
import { LEVELS } from "./groundShaders.ts";
import type { Piece, Pieces, Stack } from "./Pieces.ts";
import { ceilingsShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { COVER_FINEST } from "./source.ts";
import { createSquareProgram, drawSquare, type Mask } from "./square.ts";

/** Shadows, view of the sky, and light from all around. */
export type Work = "shadow" | "sky" | "around";

/** How much of what a kind of light needs is known around a piece, and whether more is on its way. */
interface Known {
  count: number;
  coming: boolean;
}

interface Task {
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  /** Whether the view may show some of a square of the world. */
  inSight: (corner: readonly number[], size: number) => boolean;
  /** What the shaders need to read the ground around a place of the world. */
  uniforms: (origin: readonly [number, number]) => object;
}

/** Works out the light that each piece of ground gets, once per place, so that it stays the same when the camera moves. */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  /** How each kind of light is drawn, where, and the time that it takes compared to the others. */
  private works: Record<Work, { program: ProgramInfo; stack: Stack; mask?: Mask; cost: number }>;
  /** How much is worked out in a picture, and what tells that the graphics card is done with each of the last ones. */
  private share = 0;
  private done: WebGLSync[] = [];

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.works = {
      shadow: { program: createSquareProgram(gl, shadowShader), stack: pieces.lights, mask: [true, false, false, false], cost: 2 },
      sky: { program: createSquareProgram(gl, opennessShader), stack: pieces.lights, mask: [false, true, true, true], cost: 3 },
      around: { program: createSquareProgram(gl, ceilingsShader), stack: pieces.ceilings, cost: 1 },
    };
  }

  /**
   * What is known around a piece, at its own level and at the coarser ones, where its light looks further. Only trees that are close count,
   * once they are all there.
   */
  private around({ zoom, x, y }: Piece, finest: number): Record<Work, Known> {
    let [relief, trees] = [0, 0];
    let [reliefComing, treesComing] = [false, false];
    for (let level = zoom; level > finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const piece = this.pieces.at(level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3));
        if (!piece) continue;
        relief += Number(piece.known);
        reliefComing ||= !piece.asked;
        if (level === Math.min(zoom, COVER_FINEST) && piece.known) {
          trees += Number(piece.covered);
          treesComing ||= !piece.covered;
        }
      }
    }
    const lit = { count: relief + (treesComing ? 0 : trees), coming: reliefComing };
    return { sky: { count: relief, coming: reliefComing }, shadow: lit, around: lit };
  }

  /**
   * How much to work out in this picture: a little more than what was done last as long as the graphics card keeps up, and half as much when
   * it is two pictures late, as it is always one behind when it works well. So it suits any card and any screen.
   */
  private follow() {
    const { gl } = this;
    const last = this.done.length > 1 ? this.done.shift()! : null;
    const late = last && gl.getSyncParameter(last, gl.SYNC_STATUS) !== gl.SIGNALED;
    this.share = late ? this.share / 2 : this.share + 1;
    gl.deleteSync(last);
    return this.share;
  }

  /**
   * Works out some pieces at each picture, those on the screen before the others, and the finest first: those without any light, with what
   * is known so far, then once more when all that is around them is there. What slopes send to each other comes last, as it reads their
   * light. Says whether there was anything to do.
   */
  work({ finest, moment, inSight, uniforms }: Task) {
    const { gl, pieces } = this;
    const shown = pieces.all
      .filter(({ known, zoom }) => known && zoom <= finest && zoom > finest - LEVELS)
      .map((piece) => ({ piece, around: this.around(piece, finest), seen: inSight([piece.x, piece.y].map((place) => place / 2 ** piece.zoom), 1 / 2 ** piece.zoom) }))
      .sort((a, b) => b.piece.zoom - a.piece.zoom);
    // The sky is as open at any time.
    const moments = { shadow: moment, sky: null, around: moment };
    const waiting = (work: Work) => shown
      .map(({ piece, around, seen }) => ({ work, piece, seen, before: piece.lit[work], ...around[work] }))
      .filter(({ before, count, coming }) => before?.moment !== moments[work] || (before.count < count && !coming));
    // A piece shows once its view of the sky is known, so its shadows come first.
    const direct = [...waiting("shadow"), ...waiting("sky")];
    const inOrder = [...direct.filter(({ before }) => !before), ...direct.filter(({ before }) => before), ...waiting("around")];
    const queue = [...inOrder.filter(({ seen }) => seen), ...inOrder.filter(({ seen }) => !seen)];
    if (!queue.length) return false;

    let left = this.follow();
    for (const { work, piece, count } of queue) {
      const { program, stack, mask, cost } = this.works[work];
      const size = 1 / 2 ** piece.zoom;
      pieces.aim(piece, stack);
      // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
      drawSquare(gl, program, { ...uniforms([piece.x * size, piece.y * size]), u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom }, mask);
      piece.lit[work] = { count, moment: moments[work] };
      left -= cost;
      if (left <= 0) break;
    }
    this.share -= Math.max(left, 0);
    this.done.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
}
