import { TILE_SIZE } from "@rando/engine";
import type { ProgramInfo } from "twgl.js";
import { CEILING_SIZE, LEVELS } from "./groundShaders.ts";
import { COVER_FINEST, type Piece, type Pieces } from "./Pieces.ts";
import { ceilingsShader, heldShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { SHOWN_SIZE } from "./source.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { directionOf } from "./sun.ts";

/** Shadows, view of the sky, light from all around, and light held by the photo, with the time that each takes compared to the others. */
const COSTS = { shadow: 2, sky: 3, around: 1, held: 1 };
type Work = keyof typeof COSTS;
/** How much is known around a piece for each kind of light, and whether more relief or photos are on their way. */
type Known = Record<Work, number> & { reliefComing: boolean; photosComing: boolean };

interface Task {
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  withPhotos: boolean;
  /** What the shaders need to read the ground around a place of the world. */
  uniforms: (origin: readonly [number, number]) => object;
}

/** Works out the light that each piece of ground gets, once per place, so that it stays the same when the camera moves. */
export class Lighting {
  private gl: WebGL2RenderingContext;
  private pieces: Pieces;
  private shadow: ProgramInfo;
  private sky: ProgramInfo;
  private shaded: ProgramInfo;
  private held: ProgramInfo;
  /** How much is worked out in a picture, and what tells that the graphics card is done with each of the last ones. */
  private share = 0;
  private done: WebGLSync[] = [];

  constructor(gl: WebGL2RenderingContext, pieces: Pieces) {
    this.gl = gl;
    this.pieces = pieces;
    this.shadow = createSquareProgram(gl, shadowShader);
    this.sky = createSquareProgram(gl, opennessShader);
    this.shaded = createSquareProgram(gl, ceilingsShader);
    this.held = createSquareProgram(gl, heldShader);
  }

  /**
   * What is known around a piece, at its own level and at the coarser ones, where its light looks further. Only trees that are close count,
   * once they are all there.
   */
  private around({ zoom, x, y }: Piece, finest: number): Known {
    let [relief, trees, photos] = [0, 0, 0];
    let [reliefComing, treesComing, photosComing] = [false, false, false];
    for (let level = zoom; level > finest - LEVELS && level >= 0; level--) {
      const [column, row] = [x, y].map((place) => Math.floor(place / 2 ** (zoom - level)));
      for (let i = 0; i < 9; i++) {
        const piece = this.pieces.at(level, column - 1 + (i % 3), row - 1 + Math.floor(i / 3));
        if (!piece) continue;
        relief += Number(piece.known);
        reliefComing ||= !piece.asked;
        if (level === Math.min(zoom, COVER_FINEST) && piece.known) {
          trees += Number(piece.covered > 1);
          treesComing ||= piece.covered < 2;
        }
        if (level === zoom) {
          photos += piece.photos;
          photosComing ||= piece.photoWanted || !!piece.photoAsked;
        }
      }
    }
    const ground = relief + (treesComing ? 0 : trees);
    return { sky: relief, shadow: ground, around: ground, held: ground + photos, reliefComing, photosComing };
  }

  /**
   * How much to work out in this picture: a little more as long as the graphics card keeps up, and half as much when it is two pictures
   * late, as it is always one behind when it works well. So it suits any card and any screen.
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
   * Works out some pieces at each picture, the finest before the others: first those without any light, with what is known so far, then once
   * more when all that is around them is there. What slopes send to each other comes last, as it reads their light. Says whether there was
   * anything to do.
   */
  work({ finest, moment, withPhotos, uniforms }: Task) {
    const { gl, pieces } = this;
    const shown = pieces.all
      .filter(({ known, zoom }) => known && zoom <= finest && zoom > finest - LEVELS)
      .map((piece) => ({ piece, around: this.around(piece, finest) }))
      .sort((a, b) => b.piece.zoom - a.piece.zoom);
    const waiting = (work: Work, hasChanged = (_: Piece) => false) => shown
      .filter(({ piece }) => work !== "held" || (withPhotos && piece.photo))
      .filter(({ piece, around }) => hasChanged(piece) || (piece[work] < around[work] && !(piece[work] && (around.reliefComing || (work === "held" && around.photosComing)))))
      .map(({ piece, around }) => ({ work, piece, count: around[work] }));
    const isNew = ({ work, piece }: { work: Work; piece: Piece }) => piece[work] === 0;
    // A piece shows once its view of the sky is known, so its shadows come first.
    const direct = [...waiting("shadow", (piece) => piece.shadowMoment !== moment), ...waiting("sky")];
    const queue = [...direct.filter(isNew), ...direct.filter((one) => !isNew(one)), ...waiting("around", (piece) => piece.aroundMoment !== moment), ...waiting("held")];
    if (!queue.length) {
      this.share = 0;
      return false;
    }

    const draw = (program: ProgramInfo, piece: Piece, texture = pieces.lights, tileSize = TILE_SIZE, kinds = [0], more = {}) => {
      pieces.aim(piece, texture, tileSize, kinds);
      const size = 1 / 2 ** piece.zoom;
      // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
      drawSquare(gl, program, { ...uniforms([piece.x * size, piece.y * size]), u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom, ...more });
    };
    const light: Record<Work, (piece: Piece) => void> = {
      shadow: (piece) => {
        gl.colorMask(true, false, false, false);
        draw(this.shadow, piece);
        piece.shadowMoment = moment;
      },
      sky: (piece) => {
        gl.colorMask(false, true, true, true);
        draw(this.sky, piece);
      },
      around: (piece) => {
        gl.colorMask(true, true, true, true);
        draw(this.shaded, piece, pieces.ceilings, CEILING_SIZE, [0, 1, 2]);
        piece.aroundMoment = moment;
      },
      held: (piece) => {
        const { sun } = piece.photo!;
        // The same shadows, for the sun of the photo.
        gl.colorMask(false, false, false, true);
        draw(this.shadow, piece, pieces.photos, SHOWN_SIZE, [0], { u_usualSun: directionOf(sun) });
        gl.colorMask(true, true, true, true);
        draw(this.held, piece, pieces.ceilings, CEILING_SIZE, [3], { u_photo: pieces.photos, u_photoSun: directionOf(sun), u_trust: sun.trust });
      },
    };
    let left = this.follow();
    for (const { work, piece, count } of queue) {
      light[work](piece);
      piece[work] = count;
      left -= COSTS[work];
      if (left <= 0) break;
    }
    this.done.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
    gl.colorMask(true, true, true, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
}
