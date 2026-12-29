import { modulo, TILE_SIZE } from "@rando/engine";
import pLimit from "p-limit";
import { LEVELS, PIECES, SPAN } from "./groundShaders.ts";
import { type GroundSource, type GroundTile, RETRY } from "./source.ts";

/** Height of what is not known. */
const NOTHING = -99_999;
/** Pieces of relief sent in a picture, at most. */
const ARRIVALS = 8;
/** Answers waited for at once. The rest is asked for later, and only if it is still in view: a long flight crosses many places. */
const ASKED = 32;

/** Sizes of the light of a piece, each half as wide as the one before. */
const SIZES = 4;

function createStack(gl: WebGL2RenderingContext, format: number, filter: number, sizes = 1) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, sizes, format, TILE_SIZE, TILE_SIZE, PIECES);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, gl.CLAMP_TO_EDGE);
  if (sizes > 1) {
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameteri(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return texture;
}

/** A tile of the ground, with what is known of it and how far its light was worked out. */
export interface Piece {
  zoom: number;
  x: number;
  y: number;
  /** Whether its ground is on its way, then whether it is in place or there is none, then whether there is some. */
  coming: boolean;
  answered: boolean;
  known: boolean;
  /** For which time it was lit, and in which picture. */
  lit?: { moment: number | null; at: number };
}

const createPiece = (zoom: number, x: number, y: number): Piece => ({ zoom, x, y, coming: false, answered: false, known: false });

export const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

/**
 * What is known of the ground around the camera, kept on the graphics card. Each piece belongs to a fixed place of the world, and stays
 * there as long as the camera is around.
 */
export class Pieces {
  /** Pictures that hold the same thing for every piece, one for each. */
  readonly heights: WebGLTexture;
  readonly lights: WebGLTexture;
  readonly water: WebGLTexture;
  /** None holds a place until it is asked to. */
  readonly all = Array.from({ length: PIECES }, () => createPiece(NaN, 0, 0));
  private arrivals: { piece: Piece; ground: GroundTile }[] = [];
  /** Whether some place was found empty since the last picture. */
  private foundNothing = false;
  private wanted = new Set<Piece>();
  private queue = pLimit(ASKED);
  private target: WebGLFramebuffer;
  private smaller: WebGLFramebuffer;
  private gl: WebGL2RenderingContext;
  private source: GroundSource;
  private repaint: () => void;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, repaint: () => void) {
    this.gl = gl;
    this.source = source;
    this.repaint = repaint;
    this.heights = createStack(gl, gl.R32F, gl.NEAREST);
    this.lights = createStack(gl, gl.RGBA8, gl.LINEAR, SIZES);
    this.water = createStack(gl, gl.R8, gl.LINEAR);
    this.target = gl.createFramebuffer();
    this.smaller = gl.createFramebuffer();
  }

  at(zoom: number, x: number, y: number): Piece | undefined {
    const piece = this.all[indexOf(zoom, x, y)];
    return piece.zoom === zoom && piece.x === x && piece.y === y ? piece : undefined;
  }

  /** Gives a tile its place. */
  hold(zoom: number, x: number, y: number) {
    if (this.at(zoom, x, y)) return;
    const piece = createPiece(zoom, x, y);
    piece.answered = zoom < 0 || y < 0 || y >= 2 ** zoom;
    this.all[indexOf(zoom, x, y)] = piece;
    this.empty(piece);
  }

  /** Asks for the ground of some pieces, the widest first, and gives up on the others that are not there yet. */
  want(wanted: Set<Piece>) {
    this.wanted = wanted;
    for (const piece of [...wanted].sort((a, b) => a.zoom - b.zoom)) if (!piece.answered && !piece.coming) this.ask(piece);
  }

  private async ask(piece: Piece) {
    const { zoom, x, y } = piece;
    piece.coming = true;
    while (this.wanted.has(piece)) {
      const ground = await this.queue(async () => this.wanted.has(piece) && this.source.ground(zoom, modulo(x, 2 ** zoom), y)).catch(() => undefined);
      if (ground === false) break;
      if (ground === undefined) {
        await new Promise((resolve) => setTimeout(resolve, RETRY));
        continue;
      }
      if (ground) this.arrivals.push({ piece, ground });
      else piece.answered = this.foundNothing = true;
      return this.repaint();
    }
    piece.coming = false;
  }

  /** Takes away what the piece before left in its place. */
  private empty(piece: Piece) {
    const { gl } = this;
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (const stack of [this.heights, this.lights, this.water]) {
      this.aim(piece, stack);
      gl.clearBufferfv(gl.COLOR, 0, [stack === this.heights ? NOTHING : 0, 0, 0, 0]);
    }
  }

  /** Puts pixels in the place of a piece. */
  private send(stack: WebGLTexture, { zoom, x, y }: Piece, content: GroundTile[keyof GroundTile]) {
    const { gl } = this;
    const type = content instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, indexOf(zoom, x, y), TILE_SIZE, TILE_SIZE, 1, gl.RED, type, content);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** Puts a few of the answers in their place, or a single one while a slow graphics card moves the map. Says whether there was any. */
  receive(sparing: boolean) {
    const { foundNothing } = this;
    this.foundNothing = false;
    this.arrivals = this.arrivals.filter(({ piece }) => this.at(piece.zoom, piece.x, piece.y) === piece);
    if (!this.arrivals.length) return foundNothing;
    for (const { piece, ground } of this.arrivals.splice(0, sparing ? 1 : ARRIVALS)) {
      this.send(this.heights, piece, ground.heights);
      this.send(this.water, piece, ground.water);
      piece.answered = piece.known = true;
    }
    if (this.arrivals.length) this.repaint();
    return true;
  }

  /** Draws the next pixels into the place of a piece. */
  aim({ zoom, x, y }: Piece, stack: WebGLTexture) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, stack, 0, indexOf(zoom, x, y));
    gl.viewport(0, 0, TILE_SIZE, TILE_SIZE);
  }

  /** Makes the smaller pictures of a light that was just drawn. */
  shrink({ zoom, x, y }: Piece) {
    const { gl } = this;
    const layer = indexOf(zoom, x, y);
    for (let size = 1; size < SIZES; size++) {
      for (const [where, framebuffer, from] of [[gl.READ_FRAMEBUFFER, this.target, size - 1], [gl.DRAW_FRAMEBUFFER, this.smaller, size]] as const) {
        gl.bindFramebuffer(where, framebuffer);
        gl.framebufferTextureLayer(where, gl.COLOR_ATTACHMENT0, this.lights, from, layer);
      }
      const [large, small] = [TILE_SIZE >> (size - 1), TILE_SIZE >> size];
      gl.blitFramebuffer(0, 0, large, large, 0, 0, small, small, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    }
  }
}
