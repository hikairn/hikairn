import { SEA_LEVEL, TILE_SIZE } from "@hikairn/engine";
import * as twgl from "twgl.js";
import { BEST, REACH, reachOf, WORST } from "./model.ts";
import {
  antennaShader,
  BLOCK,
  colorShader,
  screenShader,
  signalShader,
  TOLD,
  weakestShader,
  WHOLE,
} from "./shaders.ts";
import { COARSE, PAD, SIZE } from "./tiles.ts";

/**
 * Work given to the graphics card at once, at least: antennas, times the cube of the pixels that
 * they reach.
 */
const LEAST = 1e8;
/**
 * Time that the graphics card may spend on it at once, in milliseconds. More would hold up the
 * pictures of the map.
 */
const CALM = 16;

export interface Ground {
  /** Meters across a pixel. */
  meters: number;
  /** The tiles of relief that antennas are seen through, row by row, or `null` at sea. */
  relief: (ImageBitmap | null)[];
  /** How many of them are side by side. */
  across: number;
  /** Where the picture starts in them, in pixels. */
  corner: readonly [number, number];
}

/** Lets the graphics card finish, so that the map stays smooth meanwhile. */
async function finished(gl: WebGL2RenderingContext) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
  gl.flush();
  while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED)
    await new Promise((resolve) => setTimeout(resolve, 1));
  gl.deleteSync(sync);
}

/** Numbers for each antenna. */
const NUMBERS = 2;
/** Squares across what is worked out, then pixels of relief across each. */
const [SQUARES, SIDE] = [WHOLE / BLOCK, BLOCK * COARSE];

/** Draws where phones find a network, on a graphics card of its own. */
export class Painter {
  readonly gl = new OffscreenCanvas(1, 1).getContext("webgl2")!;
  private signal = twgl.createProgramInfo(this.gl, [antennaShader, signalShader]);
  private weakest = twgl.createProgramInfo(this.gl, [screenShader, weakestShader]);
  private color = twgl.createProgramInfo(this.gl, [screenShader, colorShader]);
  /**
   * What is being drawn, what it was before the last antennas, the weakest signals of its squares,
   * then the picture.
   */
  private drawn = this.level(WHOLE);
  private known = this.level(WHOLE);
  private squares = this.level(SQUARES);
  private picture = twgl.createFramebufferInfo(
    this.gl,
    [{ internalFormat: this.gl.RGBA8, minMag: this.gl.NEAREST }],
    SIZE,
    SIZE,
  );
  private corners = twgl.createBufferInfoFromArrays(this.gl, {
    corner: { numComponents: 2, data: [-1, -1, 1, -1, -1, 1, 1, 1] },
  });
  private whole = twgl.createVertexArrayInfo(this.gl, [this.weakest, this.color], this.corners);
  private relief: twgl.FramebufferInfo | null = null;

  private level(size: number) {
    const { gl } = this;
    return twgl.createFramebufferInfo(
      gl,
      [{ internalFormat: gl.R8, format: gl.RED, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE }],
      size,
      size,
    );
  }

  /** Puts the tiles of relief side by side. */
  private lay({ across, relief }: Ground) {
    const { gl } = this;
    const [width, height] = [across, relief.length / across].map((tiles) => tiles * TILE_SIZE);
    if (this.relief?.width !== width || this.relief.height !== height) {
      if (this.relief) gl.deleteTexture(this.relief.attachments[0]);
      this.relief = twgl.createFramebufferInfo(
        gl,
        [{ internalFormat: gl.RGBA8, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE }],
        width,
        height,
      );
    }
    twgl.bindFramebufferInfo(gl, this.relief);
    // The height of the sea, where there is no tile.
    gl.clearColor(...SEA_LEVEL);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, this.relief.attachments[0]);
    relief.forEach((tile, i) => {
      if (tile)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          (i % across) * TILE_SIZE,
          Math.floor(i / across) * TILE_SIZE,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          tile,
        );
    });
  }

  private fill(
    program: twgl.ProgramInfo,
    target: twgl.FramebufferInfo,
    uniforms: Record<string, unknown>,
  ) {
    const { gl } = this;
    twgl.bindFramebufferInfo(gl, target);
    gl.useProgram(program.program);
    twgl.setBuffersAndAttributes(gl, program, this.whole);
    twgl.setUniforms(program, uniforms);
    twgl.drawBufferInfo(gl, this.whole, gl.TRIANGLE_STRIP);
    gl.bindVertexArray(null);
  }

  /**
   * Whether an antenna may still add something. In towns, most of them add nothing to those drawn
   * before.
   */
  private usefulness(meters: number) {
    const weakest = this.read(this.squares, SQUARES);
    /**
     * Where the squares that can get better start, in pixels of the relief from the corner of the
     * picture, then how far from each an antenna can help.
     */
    const squares: [left: number, top: number, reach: number][] = [];
    for (let i = 0; i < SQUARES * SQUARES; i++) {
      const least = weakest[4 * i] / 255 + TOLD;
      if (least < 1)
        squares.push([
          (i % SQUARES) * SIDE - PAD * COARSE,
          Math.floor(i / SQUARES) * SIDE - PAD * COARSE,
          reachOf(WORST + least * (BEST - WORST)) / meters,
        ]);
    }
    return (column: number, row: number) => {
      for (const [left, top, reach] of squares) {
        const [across, down] = [
          Math.max(left - column, column - left - SIDE, 0),
          Math.max(top - row, row - top - SIDE, 0),
        ];
        if (across * across + down * down < reach * reach) return true;
      }
      return false;
    };
  }

  private read(from: twgl.FramebufferInfo, size: number) {
    const { gl } = this;
    twgl.bindFramebufferInfo(gl, from);
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }

  /**
   * The antennas are given by their column and row from the corner of the picture, in pixels of the
   * relief, in any order as long as it is mixed. The picture comes row by row, in red, green, blue
   * and opacity.
   */
  async paint(ground: Ground, antennas: Int16Array) {
    const { gl } = this;
    this.lay(ground);
    for (const level of [this.drawn, this.known, this.squares]) {
      twgl.bindFramebufferInfo(gl, level);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const buffer = gl.createBuffer();
    const buffers: twgl.BufferInfo = {
      ...this.corners,
      attribs: {
        ...this.corners.attribs,
        antenna: { buffer, numComponents: NUMBERS, type: gl.SHORT, normalize: false, divisor: 1 },
      },
    };
    const fewest = Math.ceil(LEAST / (REACH / ground.meters) ** 3);
    let more = fewest;
    // Reading what is not ready would make the map wait too.
    await finished(gl);
    for (let from = 0; ;) {
      const isUseful = this.usefulness(ground.meters);
      const next: number[] = [];
      for (; from < antennas.length && next.length < more * NUMBERS; from += NUMBERS) {
        if (isUseful(antennas[from], antennas[from + 1]))
          next.push(antennas[from], antennas[from + 1]);
      }
      if (!next.length) break;
      const start = performance.now();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(next), gl.STREAM_DRAW);
      twgl.bindFramebufferInfo(gl, this.drawn);
      gl.useProgram(this.signal.program);
      twgl.setBuffersAndAttributes(gl, this.signal, buffers);
      twgl.setUniforms(this.signal, {
        u_meters: ground.meters,
        u_corner: ground.corner.map((side) => side - PAD * COARSE),
        u_relief: this.relief!.attachments[0],
        u_known: this.known.attachments[0],
      });
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      twgl.drawBufferInfo(gl, buffers, gl.TRIANGLE_STRIP, 4, 0, next.length / NUMBERS);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, this.known.attachments[0]);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, WHOLE, WHOLE);
      this.fill(this.weakest, this.squares, { u_known: this.known.attachments[0] });
      await finished(gl);
      more = Math.max(fewest, performance.now() - start < CALM ? more * 2 : more >> 1);
    }
    gl.deleteBuffer(buffer);
    this.fill(this.color, this.picture, {
      u_known: this.known.attachments[0],
      u_meters: ground.meters,
    });
    await finished(gl);
    const picture = this.read(this.picture, SIZE);
    // It would be empty, and stay so.
    if (gl.isContextLost()) throw new Error("The graphics card is gone.");
    return picture;
  }
}
