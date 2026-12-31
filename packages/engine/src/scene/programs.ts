import * as twgl from "twgl.js";

const started = new WeakMap<WebGL2RenderingContext, WebGLProgram[]>();

function infoOf(gl: WebGL2RenderingContext, program: WebGLProgram) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(
      [
        gl.getProgramInfoLog(program),
        ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)),
      ].join("\n"),
    );
  }
  return twgl.createProgramInfoFromProgram(gl as unknown as WebGLRenderingContext, program);
}

/**
 * Starts to compile shaders, all at the same time. Asking what they need would wait for them, so
 * that is left to their first use. The `written` values of the first one are kept in a buffer, one
 * after the other, for programs that draw nothing.
 */
export function createProgram(
  gl: WebGL2RenderingContext,
  sources: [vertex: string, fragment: string],
  written: string[] = [],
): twgl.ProgramInfo {
  const program = gl.createProgram();
  sources.forEach((source, i) => {
    const shader = gl.createShader([gl.VERTEX_SHADER, gl.FRAGMENT_SHADER][i])!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  if (written.length) gl.transformFeedbackVaryings(program, written, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(program);
  started.set(gl, [...(started.get(gl) ?? []), program]);
  let info: twgl.ProgramInfo | undefined;
  const known = () => (info ??= infoOf(gl, program));
  return {
    program,
    get uniformSetters() {
      return known().uniformSetters;
    },
    get uniformLocations() {
      return known().uniformLocations;
    },
    get attribSetters() {
      return known().attribSetters;
    },
    get attribLocations() {
      return known().attribLocations;
    },
  };
}

/** Whether a program can be used without stopping the page. */
function isCompiled(gl: WebGL2RenderingContext, program: WebGLProgram): boolean {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  return !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
}

/** The same for every program started so far. */
export const allCompiled = (gl: WebGL2RenderingContext) =>
  (started.get(gl) ?? []).every((program) => isCompiled(gl, program));
