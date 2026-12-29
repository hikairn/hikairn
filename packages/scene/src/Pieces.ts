import { TILE_SIZE } from "@rando/engine";
import pLimit from "p-limit";
import { AROUND, AROUND_SIZE, LEVELS, SPAN } from "./groundShaders.ts";
import type { Work } from "./Lighting.ts";
import { type GroundSource, type GroundTile, RETRY } from "./source.ts";

/** Height of what is not known. */
const NOTHING = -99_999;
/** Pieces of relief sent to the graphics card in a frame. */
const ARRIVALS = 4;
/** Answers waited for at once. The rest is asked for later, and only if it is still in view: a long flight crosses many places. */
const ASKED = 32;

/** Pictures that hold the same thing for every piece: one for each level, or a few when there is more to say. */
export interface Stack {
  texture: WebGLTexture;
  /** Pixels across a piece. */
  size: number;
  /** Pictures of each level. */
  pictures: number;
}

function createStack(gl: WebGL2RenderingContext, format: number, filter: number, size: number, pictures = 1): Stack {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, SPAN * size, SPAN * size, LEVELS * pictures);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return { texture, size, pictures };
}

/** A tile of the ground, with what is known of it and how far its light was worked out. */
export interface Piece {
  zoom: number;
  x: number;
  y: number;
  /** Whether its ground was answered, even by nothing. */
  asked: boolean;
  known: boolean;
  /** For each kind of light, how much of the ground around was known when it was worked out, for which time, and in which picture. */
  lit: Partial<Record<Work, { count: number; moment: number | null; at: number }>>;
}

const createPiece = (zoom: number, x: number, y: number): Piece => ({ zoom, x, y, asked: false, known: false, lit: {} });

/** The remainder, never below 0. */
export const modulo = (value: number, by: number) => ((value % by) + by) % by;
const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

/**
 * What is known of the ground around the camera, kept on the graphics card. Each piece belongs to a fixed place of the world, and stays
 * there as long as the camera is around.
 */
export class Pieces {
  readonly heights: Stack;
  readonly lights: Stack;
  readonly water: Stack;
  readonly around: Stack;
  /** None holds a place until it is asked to. */
  readonly all = Array.from({ length: LEVELS * SPAN * SPAN }, () => createPiece(NaN, 0, 0));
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
    this.heights = createStack(gl, gl.R32F, gl.NEAREST, TILE_SIZE);
    this.lights = createStack(gl, gl.RGBA8, gl.LINEAR, TILE_SIZE);
    this.water = createStack(gl, gl.R8, gl.LINEAR, TILE_SIZE);
    this.around = createStack(gl, gl.RGBA16F, gl.LINEAR, AROUND_SIZE, AROUND);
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
      piece.asked = true;
      this.answered = true;
      this.repaint();
      if (ground) this.arrivals.push({ piece, ground });
      if (ground !== undefined) return;
      await new Promise((resolve) => setTimeout(resolve, RETRY));
    }
  }

  /** Takes away what the piece before left in its place. */
  private empty(piece: Piece) {
    const { gl } = this;
    gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (const stack of [this.heights, this.lights, this.water, this.around]) {
      const value = stack === this.heights ? NOTHING : 0;
      this.aim(piece, stack);
      gl.scissor(modulo(piece.x, SPAN) * stack.size, modulo(piece.y, SPAN) * stack.size, stack.size, stack.size);
      for (let i = 0; i < stack.pictures; i++) gl.clearBufferfv(gl.COLOR, i, [value, 0, 0, 0]);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  /** Puts pixels in the place of a piece. */
  private send({ texture, size }: Stack, { zoom, x, y }: Piece, content: GroundTile[keyof GroundTile]) {
    const { gl } = this;
    const type = content instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, modulo(x, SPAN) * size, modulo(y, SPAN) * size, modulo(zoom, LEVELS), size, size, 1, gl.RED, type, content);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** Puts a few of the answers in their place. Says whether there was any. */
  receive() {
    const { answered } = this;
    this.answered = false;
    if (answered || this.arrivals.length) this.version++;
    this.arrivals = this.arrivals.filter(({ piece }) => this.at(piece.zoom, piece.x, piece.y) === piece);
    if (!this.arrivals.length) return answered;
    for (const { piece, ground } of this.arrivals.splice(0, ARRIVALS)) {
      this.send(this.heights, piece, ground.heights);
      this.send(this.water, piece, ground.water);
      piece.known = true;
    }
    if (this.arrivals.length) this.repaint();
    return true;
  }

  /** Draws the next pixels into the place of a piece. */
  aim({ zoom, x, y }: Piece, { texture, size, pictures }: Stack) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    for (let i = 0; i < AROUND; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, i < pictures ? texture : null, 0, modulo(zoom, LEVELS) + i * LEVELS);
    gl.drawBuffers(Array.from({ length: pictures }, (_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.viewport(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
  }
}
