import { type Place, TILE_SIZE } from "@hikairn/engine";
import { createTexture, sendAsIs } from "./pictures.ts";
import type { GroundSource, GroundTile } from "./source.ts";
import { Tiles } from "./Tiles.ts";

/** Pieces by which the stacks grow, 2.6 MB each. */
const STEP = 8;
/** Answers waited for at once. With few, the coarsest ground comes first and shows, rather than share the network with all the rest. */
const ASKED = 6;
/** Sizes of the light of a piece, each half as wide as the one before. */
const SIZES = 4;

/** A tile of the ground, and how far its light was worked out. */
export interface Piece extends Place {
  ground?: GroundTile;
  /** Lowest and highest ground, in meters. */
  low: number;
  high: number;
  /** Its picture in each stack, once it is there. */
  layer?: number;
  /** For which time it was lit, in which order, and whether some ground that its light looks at could not be had. */
  lit?: { moment: number | null; at: number; partly?: boolean };
}

/** One picture of a stack: the stack, the size, then the place in it. */
type Picture = readonly [stack: WebGLTexture, level: number, layer: number];

/** A piece that is on the graphics card. */
export type Placed = Piece & { layer: number };

/** Pictures that hold the same thing for every piece, one for each. */
type Stacks = Record<"heights" | "lights" | "water", WebGLTexture>;

/** The ground around the camera, kept on the graphics card. */
export class Pieces {
  stacks!: Stacks;
  /** How many pieces they hold. */
  private size = 0;
  readonly linearHeights: boolean;
  private tiles: Tiles<Piece>;
  /** Places of the stacks that are free. */
  private layers: number[] = [];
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
    this.target = gl.createFramebuffer();
    this.smaller = gl.createFramebuffer();
    this.tiles = new Tiles<Piece>({
      atOnce: ASKED,
      places: () => this.size,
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
    this.resize(STEP);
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

  /** Lowest and highest ground in view, in meters. */
  get range(): [low: number, high: number] {
    const pieces = this.tiles.inView;
    return pieces.length ? [Math.min(...pieces.map(({ low }) => low)), Math.max(...pieces.map(({ high }) => high))] : [0, 0];
  }

  want(places: Place[]) {
    this.tiles.want(places);
  }

  /** Gives the stacks the size that the view needs. It stops the picture for a moment, so it is for a map at rest, and only when it is worth it. */
  fit() {
    const size = Math.max(Math.ceil(this.tiles.room / STEP), 1) * STEP;
    if (this.tiles.inViewCount > this.size || 2 * size < this.size) this.resize(size);
  }

  /** Makes stacks for as many pieces, with those that are there. */
  private resize(size: number) {
    const { gl, stacks: before } = this;
    const create = (settings: Parameters<typeof createTexture>[2]) => createTexture(gl, [TILE_SIZE, TILE_SIZE], { ...settings, layers: size });
    this.stacks = {
      heights: create({ format: gl.R32F, filter: this.linearHeights ? gl.LINEAR : gl.NEAREST }),
      lights: create({ format: gl.RGBA8, levels: SIZES }),
      water: create({ format: gl.R8 }),
    };
    const placed = this.tiles.all.filter((piece): piece is Placed => piece.layer !== undefined);
    if (before) {
      gl.disable(gl.SCISSOR_TEST);
      for (const name of ["heights", "lights", "water"] as const) {
        const levels = name === "lights" ? SIZES : 1;
        placed.forEach(({ layer }, i) => { for (let level = 0; level < levels; level++) this.copy([before[name], level, layer], [this.stacks[name], level, i]); });
        gl.deleteTexture(before[name]);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    placed.forEach((piece, i) => { piece.layer = i; });
    this.size = size;
    this.layers = Array.from({ length: size - placed.length }, (_, i) => placed.length + i);
    // Those who read the stacks have to look at them again.
    this.answered = true;
  }

  /** Draws a picture of a stack into another one, from a size to the same or to a smaller one. */
  private copy(from: Picture, to: Picture) {
    const { gl } = this;
    for (const [where, framebuffer, [stack, level, layer]] of [[gl.READ_FRAMEBUFFER, this.target, from], [gl.DRAW_FRAMEBUFFER, this.smaller, to]] as const) {
      gl.bindFramebuffer(where, framebuffer);
      gl.framebufferTextureLayer(where, gl.COLOR_ATTACHMENT0, stack, level, layer);
    }
    const [large, small] = [from, to].map(([, level]) => TILE_SIZE >> level);
    gl.blitFramebuffer(0, 0, large, large, 0, 0, small, small, gl.COLOR_BUFFER_BIT, large === small ? gl.NEAREST : gl.LINEAR);
  }

  /** Puts pixels in the place of a piece. */
  private send(stack: WebGLTexture, layer: number, content: Float32Array | Uint8Array) {
    const { gl } = this;
    const type = content instanceof Float32Array ? gl.FLOAT : gl.UNSIGNED_BYTE;
    sendAsIs(gl);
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
      this.send(this.stacks.heights, layer, piece.ground!.heights);
      this.send(this.stacks.water, layer, piece.ground!.water);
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
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.stacks.lights, 0, layer);
    gl.viewport(0, 0, TILE_SIZE, TILE_SIZE);
  }

  /** Makes the smaller pictures of a light that was just drawn. */
  shrink(layer: number) {
    const { lights } = this.stacks;
    for (let size = 1; size < SIZES; size++) this.copy([lights, size - 1, layer], [lights, size, layer]);
  }
}
