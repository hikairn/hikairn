import { type GroundSource, RETRY } from "./source.ts";

/** The picture of the biomes of the Earth. Until it is there, all the ground is bare. */
export class Biomes {
  readonly texture: WebGLTexture;
  private arrived?: TexImageSource;
  private gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, repaint: () => void) {
    this.gl = gl;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const ask = () => source.biomes().then((picture) => {
      this.arrived = picture;
      repaint();
    }).catch(() => setTimeout(ask, RETRY));
    ask();
  }

  /** Puts the picture in its place, while nothing else draws. Says whether it has just come. */
  receive() {
    const { gl, arrived } = this;
    if (!arrived) return false;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, arrived);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.arrived = undefined;
    return true;
  }
}
