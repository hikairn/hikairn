import { TILE_SIZE } from "@hikairn/engine";
import { LEVELS, SPAN } from "./groundShaders.ts";
import type { GroundSource, GroundTile } from "./source.ts";
import { type Place, Tiles } from "./Tiles.ts";

/** Pieces kept on the graphics card, 2.6 MB each: all that the windows hold, or on a phone the 78 that its screen needs at most, on its side. */
const ROOM = Math.min(screen.width, screen.height) < 600 ? 80 : LEVELS * SPAN * SPAN;
/** Answers waited for at once. With few, the coarsest ground comes first and shows, rather than share the network with all the rest. */
const ASKED = 6;
/** Sizes of the light of a piece, each half as wide as the one before. */
const SIZES = 4;

function createStack(gl: WebGL2RenderingContext, format: number, filter: number, sizes = 1) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, sizes, format, TILE_SIZE, TILE_SIZE, ROOM);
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

/** A tile of the ground, and how far its light was worked out. */
export interface Piece extends Place {
  ground?: GroundTile;
  /** Lowest and highest ground, in metres. */
  low: number;
  high: number;
  /** Its picture in each stack, once it is there. */
  layer?: number;
  /** For which time it was lit, in which order, and whether some ground that its light looks at could not be had. */
  lit?: { moment: number | null; at: number; partly?: boolean };
}

/** A piece that is on the graphics card. */
export type Placed = Piece & { layer: number };

/** The ground around the camera, kept on the graphics card. */
export class Pieces {
  /** Pictures that hold the same thing for every piece, one for each. */
  readonly heights: WebGLTexture;
  readonly linearHeights: boolean;
  readonly lights: WebGLTexture;
  readonly water: WebGLTexture;
  private tiles: Tiles<Piece>;
  private layers = Array.from({ length: ROOM }, (_, layer) => layer);
  private arrivals: Piece[] = [];
  private answered = false;
  private target: WebGLFramebuffer;
  private smaller: WebGLFramebuffer;
  private gl: WebGL2RenderingContext;
  private repaint: () => void;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, repaint: () => void) {
    this.gl = gl;
    this.repaint = repaint;
    this.linearHeights = !!gl.getExtension("OES_texture_float_linear");
    this.heights = createStack(gl, gl.R32F, this.linearHeights ? gl.LINEAR : gl.NEAREST);
    this.lights = createStack(gl, gl.RGBA8, gl.LINEAR, SIZES);
    this.water = createStack(gl, gl.R8, gl.LINEAR);
    this.target = gl.createFramebuffer();
    this.smaller = gl.createFramebuffer();
    this.tiles = new Tiles<Piece>({
      atOnce: ASKED,
      room: ROOM,
      load: async (place) => {
        const ground = await source.ground(place.zoom, place.x, place.y);
        if (!ground) return null;
        const piece = { ...place, ground, low: ground.low, high: ground.high };
        this.arrivals.push(piece);
        return piece;
      },
      free: (piece) => {
        if (piece.layer !== undefined) this.layers.push(piece.layer);
        else this.arrivals = this.arrivals.filter((other) => other !== piece);
      },
      ready: () => {
        this.answered = true;
        repaint();
      },
    });
  }

  /** The piece of a place, `null` when there is no ground there, or `undefined` as long as nobody knows. */
  at(place: Place) {
    const piece = this.tiles.get(place);
    return piece && piece.layer === undefined ? undefined : (piece as Placed | null | undefined);
  }

  /** Whether a piece will soon be there. */
  awaits(place: Place) {
    return this.tiles.awaits(place) || !!this.tiles.get(place)?.ground;
  }

  /** Lowest and highest ground in view, in metres. */
  get range(): [low: number, high: number] {
    const pieces = this.tiles.inView;
    return pieces.length ? [Math.min(...pieces.map(({ low }) => low)), Math.max(...pieces.map(({ high }) => high))] : [0, 0];
  }

  want(places: Place[]) {
    this.tiles.want(places);
  }

  /** Puts pixels in the place of a piece. */
  private send(stack: WebGLTexture, layer: number, content: Float32Array | Uint8Array) {
    const { gl } = this;
    const type = content instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, stack);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, TILE_SIZE, TILE_SIZE, 1, gl.RED, type, content);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** Puts some of the arrivals on the graphics card. Says whether anything new is known. */
  receive(take: (asked: number) => number) {
    const { gl, arrivals, layers } = this;
    const placed = arrivals.splice(0, take(Math.min(arrivals.length, layers.length)));
    for (const piece of placed) {
      const layer = layers.pop()!;
      this.send(this.heights, layer, piece.ground!.heights);
      this.send(this.water, layer, piece.ground!.water);
      piece.ground = undefined;
      piece.layer = layer;
      // The light of the piece that was there before.
      this.aim(layer);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    }
    if (arrivals.length && layers.length) this.repaint();
    const changed = this.answered || placed.length > 0;
    this.answered = false;
    return changed;
  }

  /** Draws the next pixels into the light of a piece. */
  aim(layer: number) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.lights, 0, layer);
    gl.viewport(0, 0, TILE_SIZE, TILE_SIZE);
  }

  /** Makes the smaller pictures of a light that was just drawn. */
  shrink(layer: number) {
    const { gl } = this;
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
