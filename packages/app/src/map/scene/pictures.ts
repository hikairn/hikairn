/** A picture that shaders can draw into, then read. */
export interface Picture {
  framebuffer: WebGLFramebuffer;
  colours: WebGLTexture;
  depths: WebGLTexture | null;
}

/** Two frames in turn: the one being drawn, and the one before. */
export interface Frame {
  /** What the map draws on the screen, with its depth. */
  drawn: Picture;
  /** The same once lit. */
  lit: Picture;
}

function createPicture(gl: WebGL2RenderingContext, width: number, height: number, format: number, withDepth: boolean): Picture {
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const attach = (inside: number, attachment: number, filter: number) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, inside, width, height);
    for (const setting of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, setting, filter);
    for (const setting of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, setting, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, texture, 0);
    return texture;
  };
  return {
    framebuffer,
    colours: attach(format, gl.COLOR_ATTACHMENT0, gl.LINEAR),
    depths: withDepth ? attach(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT, gl.NEAREST) : null,
  };
}

export const createFrame = (gl: WebGL2RenderingContext, width: number, height: number): Frame => ({
  drawn: createPicture(gl, width, height, gl.RGBA8, true),
  // Fine enough to fade slowly without getting stuck between two shades.
  lit: createPicture(gl, width, height, gl.RGB10_A2, false),
});

export function deleteFrame(gl: WebGL2RenderingContext, { drawn, lit }: Frame) {
  for (const { framebuffer, colours, depths } of [drawn, lit]) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(colours);
    gl.deleteTexture(depths);
  }
}
