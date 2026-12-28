import { TILE_SIZE } from "@rando/engine";
import type { ProgramInfo } from "twgl.js";
import { CEILING_SIZE, LEVELS } from "./groundShaders.ts";
import { COVER_FINEST, type Piece, type Pieces } from "./Pieces.ts";
import { ceilingsShader, heldShader, opennessShader, shadowShader } from "./shadeShaders.ts";
import { SHOWN_SIZE } from "./source.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { directionOf } from "./sun.ts";

/** Pieces of ground whose view of the sky, then shadows, then light from all around, then light held by the photo, are worked out in a frame. */
const IN_A_FRAME = { sky: 3, shadow: 8, around: 8, held: 12 };
type Work = keyof typeof IN_A_FRAME;
/** How much is known around a piece for each kind of light, and whether more relief or photos are on their way. */
type Known = Record<Work, number> & { reliefComing: boolean; photosComing: boolean };

interface Task {
  /** Zoom of the finest level. */
  finest: number;
  /** Time chosen for the light, or nothing for the usual one. */
  moment: number | null;
  /** Corners of the tiles whose relief is there, or on its way in: light is worked out once for it, and not at each step. */
  known: number[];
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
   * Works out a few pieces at each frame, the finest before the others: first those without any light, with what is known so far, then once
   * more when all that is around them is there. What slopes send to each other comes last, as it reads their light. Says whether there was
   * anything to do.
   */
  work({ finest, moment, known: settled, withPhotos, uniforms }: Task) {
    const { gl, pieces } = this;
    const shown = pieces.all
      .filter(({ known, zoom }) => known && zoom <= finest && zoom > finest - LEVELS)
      .map((piece) => ({ piece, around: this.around(piece, finest) }))
      .sort((a, b) => b.piece.zoom - a.piece.zoom);
    const waiting = (work: Work, hasChanged = (_: Piece) => false) => shown
      .filter(({ piece, around }) => hasChanged(piece) || (piece[work] < around[work] && !(piece[work] && (around.reliefComing || (work === "held" && around.photosComing)))))
      .map(({ piece, around }) => ({ piece, count: around[work] }))
      .sort((a, b) => Number(a.piece[work] > 0) - Number(b.piece[work] > 0));
    const [skies, shadows, arounds] = [waiting("sky"), waiting("shadow", (piece) => piece.shadowMoment !== moment), waiting("around", (piece) => piece.aroundMoment !== moment)];
    const holding = withPhotos ? waiting("held").filter(({ piece }) => piece.photo) : [];
    if (![skies, shadows, arounds, holding].some(({ length }) => length)) return false;

    const draw = (program: ProgramInfo, lit: { piece: Piece }[], texture = pieces.lights, tileSize = TILE_SIZE, kinds = [0], more = (_: Piece) => ({})) => {
      for (const { piece } of lit) {
        pieces.aim(piece, texture, tileSize, kinds);
        const size = 1 / 2 ** piece.zoom;
        // Relative to the piece itself, as positions in the whole world are too large for the graphics card.
        drawSquare(gl, program, { ...uniforms([piece.x * size, piece.y * size]), u_known: settled, u_tile: [0, 0, size], u_ownLevel: finest - piece.zoom, ...more(piece) });
      }
    };
    gl.colorMask(false, true, true, true);
    draw(this.sky, skies.slice(0, IN_A_FRAME.sky));
    for (const { piece, count } of skies.slice(0, IN_A_FRAME.sky)) piece.sky = count;
    gl.colorMask(true, false, false, false);
    draw(this.shadow, shadows.slice(0, IN_A_FRAME.shadow));
    for (const { piece, count } of shadows.slice(0, IN_A_FRAME.shadow)) Object.assign(piece, { shadow: count, shadowMoment: moment });
    gl.colorMask(true, true, true, true);
    if (skies.length <= IN_A_FRAME.sky && shadows.length <= IN_A_FRAME.shadow) {
      draw(this.shaded, arounds.slice(0, IN_A_FRAME.around), pieces.ceilings, CEILING_SIZE, [0, 1, 2]);
      for (const { piece, count } of arounds.slice(0, IN_A_FRAME.around)) Object.assign(piece, { around: count, aroundMoment: moment });
    }
    if (skies.length <= IN_A_FRAME.sky && pieces.photos) {
      const next = holding.slice(0, IN_A_FRAME.held);
      const sunOf = ({ photo }: Piece) => directionOf(photo!.sun);
      // The same shadows, for the sun of the photo.
      gl.colorMask(false, false, false, true);
      draw(this.shadow, next, pieces.photos, SHOWN_SIZE, [0], (piece) => ({ u_usualSun: sunOf(piece) }));
      gl.colorMask(true, true, true, true);
      draw(this.held, next, pieces.ceilings, CEILING_SIZE, [3], (piece) => ({ u_photo: pieces.photos, u_photoSun: sunOf(piece), u_trust: piece.photo!.sun.trust }));
      for (const { piece, count } of next) piece.held = count;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }
}
