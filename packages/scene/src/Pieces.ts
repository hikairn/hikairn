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

function createStack(gl: WebGL2RenderingContext, format: number, filter: number) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, TILE_SIZE, TILE_SIZE, PIECES);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return texture;
}

/** A tile of the ground, with what is known of it and how far its light was worked out. */
export interface Piece {
  zoom: number;
  x: number;
  y: number;
  /** Whether its ground was answered and is in place, or there is none. */
  asked: boolean;
  known: boolean;
  /** How much of the ground around was known when it was lit, for which time, and in which picture. */
  lit?: { count: number; moment: number | null; at: number };
}

const createPiece = (zoom: number, x: number, y: number): Piece => ({ zoom, x, y, asked: false, known: false });

const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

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
  /** How many times what is known changed. */
  version = 0;
  /** Whether something was answered since the last frame, even by nothing. */
  private answered = false;
  private queue = pLimit(ASKED);
  private target: WebGLFramebuffer;
  private gl: WebGL2RenderingContext;
  private source: GroundSource;
  private repaint: () => void;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, repaint: () => void) {
    this.gl = gl;
    this.source = source;
    this.repaint = repaint;
    this.heights = createStack(gl, gl.R32F, gl.NEAREST);
    this.lights = createStack(gl, gl.RGBA8, gl.LINEAR);
    this.water = createStack(gl, gl.R8, gl.LINEAR);
    this.target = gl.createFramebuffer();
  }

  at(zoom: number, x: number, y: number): Piece | undefined {
    const piece = this.all[indexOf(zoom, x, y)];
    return piece.zoom === zoom && piece.x === x && piece.y === y ? piece : undefined;
  }

  /** Gives a tile its place, and asks for what is there. Says whether it is new. */
  hold(zoom: number, x: number, y: number) {
    if (this.at(zoom, x, y)) return false;
    const piece = createPiece(zoom, x, y);
    this.all[indexOf(zoom, x, y)] = piece;
    this.empty(piece);
    this.version++;
    if (zoom < 0 || y < 0 || y >= 2 ** zoom) piece.asked = true;
    else this.ask(piece);
    return true;
  }

  private async ask(piece: Piece) {
    const { zoom, y } = piece;
    const x = modulo(piece.x, 2 ** zoom);
    const held = () => this.at(zoom, piece.x, y) === piece;
    while (held()) {
      const ground = await this.queue(() => (held() ? this.source.ground(zoom, x, y) : null)).catch(() => undefined);
      if (ground) this.arrivals.push({ piece, ground });
      else piece.asked = this.answered = true;
      this.repaint();
      if (ground !== undefined) return;
      await new Promise((resolve) => setTimeout(resolve, RETRY));
    }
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
    const { answered } = this;
    this.answered = false;
    if (answered || this.arrivals.length) this.version++;
    this.arrivals = this.arrivals.filter(({ piece }) => this.at(piece.zoom, piece.x, piece.y) === piece);
    if (!this.arrivals.length) return answered;
    for (const { piece, ground } of this.arrivals.splice(0, sparing ? 1 : ARRIVALS)) {
      this.send(this.heights, piece, ground.heights);
      this.send(this.water, piece, ground.water);
      piece.asked = piece.known = true;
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
}
