import { TILE_SIZE } from "@rando/engine";
import { AROUND, CEILING_SIZE, LEVELS, SIZE, SPAN } from "./groundShaders.ts";
import { BRIGHTNESS_SIZE, COVER_SIZE, type GroundSource, type ShownPhoto } from "./source.ts";

/** From here, a pixel of the cover is as large as a tree. */
export const COVER_FINEST = 14;
/** Zoom from which the light of photos is looked for. Before it, the Earth is seen from too far for its relief to show. */
const PHOTOS_FROM = 8;
/** Photos this many levels finer than a piece still tell what is shown of it. */
const FINER_PHOTOS = 3;
/** Height of what is not known. */
const NOTHING = -99_999;
/** Pieces of relief sent to the graphics card in a frame. */
const ARRIVALS = 4;
/** Waiting time before what failed is asked again, in milliseconds. */
const RETRY = 5000;

/** A picture for each level. */
function createStack(gl: WebGL2RenderingContext, format: number, filter: number, size = SIZE, layers = LEVELS) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, format, size, size, layers);
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, side, filter);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return texture;
}

/** A tile of the ground, with what is known of it and how far its light was worked out. */
export interface Piece {
  key: string;
  zoom: number;
  x: number;
  y: number;
  /** Whether its relief was answered, even by nothing. */
  asked: boolean;
  known: boolean;
  /** 1 once its water and glaciers are there, 2 with its trees. */
  covered: number;
  /** How much of the relief around was known when its light was worked out, and for which time. */
  sky: number;
  shadow: number;
  around: number;
  shadowMoment?: number | null;
  aroundMoment?: number | null;
  held: number;
  /** When its light held by the photo started to come in. */
  heldSince?: number;
  heldShare: number;
  /** The photo that the map shows there, and whether there may be a better one than that. */
  photo?: ShownPhoto;
  photoWanted: boolean;
  photoAsked?: boolean;
}

/** The remainder, never below 0. */
export const modulo = (value: number, by: number) => ((value % by) + by) % by;
export const keyOf = (zoom: number, x: number, y: number) => `${zoom}/${x}/${y}`;
const indexOf = (zoom: number, x: number, y: number) => (modulo(zoom, LEVELS) * SPAN + modulo(y, SPAN)) * SPAN + modulo(x, SPAN);

const NO_PHOTO = new Uint8Array(BRIGHTNESS_SIZE ** 2 * 2);
/** Whether a photo that was just drawn may show a piece better than what it has. Nothing does better than its own photo. */
function showsBetter({ zoom, x, y, photo }: Piece, z: number, column: number, row: number) {
  if (zoom < PHOTOS_FROM || z > zoom + FINER_PHOTOS || photo?.zoom === zoom || (z < zoom && z <= (photo?.zoom ?? -1))) return false;
  // Both at the coarser of the two zooms.
  const at = (place: number, from: number) => Math.floor(place / 2 ** Math.max(from === z ? z - zoom : zoom - z, 0));
  return at(modulo(x, 2 ** zoom), zoom) === at(column, z) && at(y, zoom) === at(row, z);
}

const emptyPiece = (key: string, zoom: number, x: number, y: number): Piece =>
  ({ key, zoom, x, y, asked: false, known: false, covered: 0, sky: 0, shadow: 0, around: 0, held: 0, heldShare: 0, photoWanted: zoom >= PHOTOS_FROM });

/**
 * What is known of the ground around the camera, kept on the graphics card. Each piece belongs to a fixed place of the world, and stays
 * there as long as the camera is around.
 */
export class Pieces {
  readonly heights: WebGLTexture;
  readonly lights: WebGLTexture;
  readonly covers: WebGLTexture;
  readonly ceilings: WebGLTexture;
  /** For each photo, the share of the sun that got there, then its brightness. */
  photos?: WebGLTexture;
  readonly all = Array.from({ length: LEVELS * SPAN * SPAN }, () => emptyPiece("", 0, 0, 0));
  private arrivals: { piece: Piece; content: Float32Array | Uint8Array | ShownPhoto }[] = [];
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
    this.covers = createStack(gl, gl.RGBA8, gl.LINEAR, SPAN * COVER_SIZE);
    this.ceilings = createStack(gl, gl.RGBA16F, gl.LINEAR, SPAN * CEILING_SIZE, LEVELS * AROUND);
    this.target = gl.createFramebuffer();
  }

  at(zoom: number, x: number, y: number): Piece | undefined {
    const piece = this.all[indexOf(zoom, x, y)];
    return piece.key === keyOf(zoom, x, y) ? piece : undefined;
  }

  /** Gives a tile its place, and asks for its relief if it is not there. Says whether it is new. */
  hold(zoom: number, x: number, y: number) {
    const { gl } = this;
    const index = indexOf(zoom, x, y);
    const key = keyOf(zoom, x, y);
    if (this.all[index].key === key) return false;
    const piece = emptyPiece(key, zoom, x, y);
    this.all[index] = piece;
    gl.enable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    for (const [texture, size, value] of [[this.heights, TILE_SIZE, NOTHING], [this.lights, TILE_SIZE, 0], [this.covers, COVER_SIZE, 0], [this.ceilings, CEILING_SIZE, 0]] as const) {
      const kinds = texture === this.ceilings ? Array.from({ length: AROUND }, (_, i) => i) : [0];
      this.aim(piece, texture, size, kinds);
      gl.scissor(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
      for (const kind of kinds) gl.clearBufferfv(gl.COLOR, kind, [value, value, value, 0]);
    }
    gl.disable(gl.SCISSOR_TEST);
    if (this.photos) this.send(this.photos, piece, BRIGHTNESS_SIZE, gl.RG, gl.UNSIGNED_BYTE, NO_PHOTO);
    if (zoom < 0 || y < 0 || y >= 2 ** zoom) {
      piece.asked = true;
      return true;
    }
    const column = modulo(x, 2 ** zoom);
    const ask = async (request: () => Promise<Float32Array | Uint8Array | null>) => {
      while (this.all[index] === piece) {
        const content = await request().catch(() => undefined);
        piece.asked = true;
        this.repaint();
        if (content) this.arrivals.push({ piece, content });
        if (content !== undefined) return;
        await new Promise((resolve) => setTimeout(resolve, RETRY));
      }
    };
    const askAll = async () => {
      await ask(() => this.source.heights(zoom, column, y));
      if (zoom > COVER_FINEST) return;
      await ask(() => this.source.cover(zoom, column, y, false));
      // Trees stand on the relief, so they come after it.
      await ask(() => this.source.cover(zoom, column, y, true));
    };
    askAll();
    return true;
  }

  /** To call each time that the map gets a photo. */
  notePhoto(zoom: number, x: number, y: number) {
    for (const piece of this.all) if (showsBetter(piece, zoom, x, y)) piece.photoWanted = true;
    this.repaint();
  }

  /** Asks for the photos that the map shows, where there may be a better one than before. */
  askPhotos() {
    for (const piece of this.all) if (piece.photoWanted && !piece.photoAsked) this.askPhoto(piece);
  }

  /** Asks for what the map shows of a piece, and for where the sun was in it. Nothing is loaded for that. */
  private async askPhoto(piece: Piece) {
    const { gl } = this;
    piece.photoWanted = false;
    piece.photoAsked = true;
    this.photos ??= createStack(gl, gl.RG8, gl.LINEAR, SPAN * BRIGHTNESS_SIZE);
    const { zoom, x, y } = piece;
    try {
      const photo = await this.source.photo(zoom, modulo(x, 2 ** zoom), y);
      if (!photo) return;
      this.arrivals.push({ piece, content: photo });
      this.repaint();
    } catch {
      setTimeout(() => (piece.photoWanted = true), RETRY);
    } finally {
      piece.photoAsked = false;
    }
  }

  /** Puts pixels in the place of a piece. */
  private send(texture: WebGLTexture, { zoom, x, y }: Piece, size: number, format: number, type: number, content: Float32Array | Uint8Array) {
    const { gl } = this;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, modulo(x, SPAN) * size, modulo(y, SPAN) * size, modulo(zoom, LEVELS), size, size, 1, format, type, content);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** Puts a few of the answers in their place. Says whether there was any. */
  receive() {
    const { gl } = this;
    this.arrivals = this.arrivals.filter(({ piece }) => this.at(piece.zoom, piece.x, piece.y) === piece);
    if (!this.arrivals.length) return false;
    for (const { piece, content } of this.arrivals.splice(0, ARRIVALS)) {
      if (content instanceof Float32Array) {
        this.send(this.heights, piece, TILE_SIZE, gl.RED, gl.FLOAT, content);
        piece.known = true;
      } else if (content instanceof Uint8Array) {
        this.send(this.covers, piece, COVER_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, content);
        piece.covered++;
      } else {
        // The first of the two is the share of the sun that got there, which is worked out next.
        const pixels = new Uint8Array(NO_PHOTO.length);
        content.brightness.forEach((value, i) => (pixels[i * 2 + 1] = value));
        this.send(this.photos!, piece, BRIGHTNESS_SIZE, gl.RG, gl.UNSIGNED_BYTE, pixels);
        piece.photo = content;
        // It is also seen from the edges of those beside it.
        for (let i = 0; i < 9; i++) {
          const beside = this.at(piece.zoom, piece.x - 1 + (i % 3), piece.y - 1 + Math.floor(i / 3));
          if (beside) beside.held = 0;
        }
      }
    }
    if (this.arrivals.length) this.repaint();
    return true;
  }

  /** Draws the next pixels into the place of a piece, in one or more pictures of its level. */
  aim({ zoom, x, y }: Piece, texture: WebGLTexture, size: number, kinds: number[]) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    for (let i = 0; i < AROUND; i++) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, i in kinds ? texture : null, 0, modulo(zoom, LEVELS) + (kinds[i] ?? 0) * LEVELS);
    gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.viewport(modulo(x, SPAN) * size, modulo(y, SPAN) * size, size, size);
  }
}
