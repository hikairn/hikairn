import { SEA_LEVEL } from "@hikairn/engine";
import * as twgl from "twgl.js";
import { REACH } from "./model.ts";
import { antennaShader, BLOCK, colourShader, screenShader, signalShader, weakestShader, WHOLE } from "./shaders.ts";
import { PAD, SIZE } from "./tiles.ts";

/** Work given to the graphics card at once, at least: antennas, times the cube of the pixels that they reach. Those that would add nothing are then known. */
const LEAST = 1e8;
/** Time that the graphics card may spend on it at once, in milliseconds. More would hold up the pictures of the map. */
const CALM = 16;

export interface Ground {
  /** Metres across a pixel. */
  metres: number;
  /** Tiles of relief around the one of the picture, on each side. */
  around: number;
  /** The tiles, row by row, or `null` at sea. */
  relief: (ImageBitmap | null)[];
}

/** Lets the graphics card finish, so that the map stays smooth meanwhile. */
async function finished(gl: WebGL2RenderingContext) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
  gl.flush();
  while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((resolve) => setTimeout(resolve, 1));
  gl.deleteSync(sync);
}

/** Numbers for each antenna, on two bytes each. */
const [NUMBERS, BYTES] = [2, 2];

/** Draws where phones find a network, on a graphics card of its own. */
export class Painter {
  private canvas = new OffscreenCanvas(SIZE, SIZE);
  readonly gl = this.canvas.getContext("webgl2")!;
  private signal = twgl.createProgramInfo(this.gl, [antennaShader, signalShader]);
  private weakest = twgl.createProgramInfo(this.gl, [screenShader, weakestShader]);
  private colour = twgl.createProgramInfo(this.gl, [screenShader, colourShader]);
  /** What is being drawn, what it was before the last antennas, and the weakest signals of its squares. */
  private drawn = this.level(WHOLE);
  private known = this.level(WHOLE);
  private squares = this.level(WHOLE / BLOCK);
  private corners = twgl.createBufferInfoFromArrays(this.gl, { corner: { numComponents: 2, data: [-1, -1, 1, -1, -1, 1, 1, 1] } });
  private whole = twgl.createVertexArrayInfo(this.gl, [this.weakest, this.colour], this.corners);
  private relief: twgl.FramebufferInfo | null = null;

  private level(size: number) {
    const { gl } = this;
    return twgl.createFramebufferInfo(gl, [{ internalFormat: gl.R8, format: gl.RED, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE }], size, size);
  }

  /** Puts the tiles of relief side by side. */
  private lay({ around, relief }: Ground) {
    const { gl } = this;
    const across = 2 * around + 1;
    const side = across * SIZE;
    if (this.relief?.width !== side) {
      if (this.relief) gl.deleteTexture(this.relief.attachments[0]);
      this.relief = twgl.createFramebufferInfo(gl, [{ internalFormat: gl.RGBA8, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE }], side, side);
    }
    twgl.bindFramebufferInfo(gl, this.relief);
    // The height of the sea, where there is no tile.
    gl.clearColor(...SEA_LEVEL);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, this.relief.attachments[0]);
    relief.forEach((tile, i) => {
      if (tile) gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % across) * SIZE, Math.floor(i / across) * SIZE, gl.RGBA, gl.UNSIGNED_BYTE, tile);
    });
  }

  private fill(program: twgl.ProgramInfo, target: twgl.FramebufferInfo | null, uniforms: Record<string, unknown>) {
    const { gl } = this;
    twgl.bindFramebufferInfo(gl, target);
    gl.useProgram(program.program);
    twgl.setBuffersAndAttributes(gl, program, this.whole);
    twgl.setUniforms(program, uniforms);
    twgl.drawBufferInfo(gl, this.whole, gl.TRIANGLE_STRIP);
    gl.bindVertexArray(null);
  }

  /** The antennas are given by their column and row from the corner of the picture, in any order as long as it is mixed. */
  async paint(ground: Ground, antennas: Int16Array) {
    const { gl } = this;
    this.lay(ground);
    for (const level of [this.drawn, this.known, this.squares]) {
      twgl.bindFramebufferInfo(gl, level);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const buffers: twgl.BufferInfo = {
      ...this.corners, attribs: { ...this.corners.attribs, antenna: { buffer: twgl.createBufferFromTypedArray(gl, antennas), numComponents: NUMBERS, type: gl.SHORT, normalize: false, divisor: 1 } },
    };
    const count = antennas.length / NUMBERS;
    const fewest = Math.ceil(LEAST / (REACH / ground.metres) ** 3);
    let more = fewest;
    for (let from = 0; from < count;) {
      const start = performance.now();
      buffers.attribs!.antenna.offset = from * NUMBERS * BYTES;
      twgl.bindFramebufferInfo(gl, this.drawn);
      gl.useProgram(this.signal.program);
      twgl.setBuffersAndAttributes(gl, this.signal, buffers);
      twgl.setUniforms(this.signal, {
        u_metres: ground.metres, u_margin: ground.around * SIZE - PAD, u_relief: this.relief!.attachments[0], u_known: this.known.attachments[0], u_squares: this.squares.attachments[0],
      });
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      twgl.drawBufferInfo(gl, buffers, gl.TRIANGLE_STRIP, 4, 0, Math.min(more, count - from));
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, this.known.attachments[0]);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, WHOLE, WHOLE);
      this.fill(this.weakest, this.squares, { u_known: this.known.attachments[0] });
      await finished(gl);
      from += more;
      more = Math.max(fewest, performance.now() - start < CALM ? more * 2 : more >> 1);
    }
    gl.deleteBuffer(buffers.attribs!.antenna.buffer!);
    this.fill(this.colour, null, { u_known: this.known.attachments[0], u_metres: ground.metres });
    return this.canvas.transferToImageBitmap();
  }
}
