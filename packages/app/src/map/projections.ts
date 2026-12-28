import type { Map as MapLibre } from "maplibre-gl";

type Programs = MapLibre["painter"]["programCache"];
type Variant = Parameters<Programs["getProgram"]>[0];
type Form = Variant["projectionShaderVariant"];

/**
 * MapLibre has each of its programs twice, for its flat map and for its globe, and only compiles the second one once a zoom reaches it, which
 * stops the page for a second. Here the other one is compiled beforehand, in the background, then handed over while the map is still.
 */
export function prepareProjections(map: MapLibre) {
  const { context: { gl }, programCache } = map.painter;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const own = programCache.getProgram.bind(programCache);
  const seen = new WeakSet<WebGLProgram>();
  const found: { program: WebGLProgram; variant: Variant }[] = [];
  const started: { twin: WebGLProgram; variant: Variant }[] = [];
  let working = false;
  const [pixel, colour] = [gl.createFramebuffer(), gl.createRenderbuffer()];
  gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, pixel);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const signed: number[] = [gl.INT, gl.INT_VEC2, gl.INT_VEC3, gl.INT_VEC4];
  const unsigned: number[] = [gl.UNSIGNED_INT, gl.UNSIGNED_INT_VEC2, gl.UNSIGNED_INT_VEC3, gl.UNSIGNED_INT_VEC4];
  /** Graphics cards only finish a program when it first draws, so it draws a triangle that nobody sees. */
  const draw = (program: WebGLProgram) => {
    const inputs = Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) }, (_, i) => {
      const { name, type } = gl.getActiveAttrib(program, i)!;
      const at = gl.getAttribLocation(program, name);
      if (signed.includes(type)) gl.vertexAttribI4i(at, 0, 0, 0, 0);
      if (unsigned.includes(type)) gl.vertexAttribI4ui(at, 0, 0, 0, 0);
      return at;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, pixel);
    gl.bindVertexArray(null);
    gl.useProgram(program);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const at of inputs) gl.vertexAttrib4f(at, 0, 0, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    map.painter.context.setDirty();
  };

  programCache.getProgram = (variant) => {
    const made = own(variant);
    if (!seen.has(made.program)) {
      seen.add(made.program);
      found.push({ program: made.program, variant });
    }
    return made;
  };

  const start = ({ program, variant }: (typeof found)[number]) => {
    const projections = map.style.projection as unknown as Record<string, { shaderVariantName: string; shaderDefine: string; shaderPreludeCode: Form["prelude"] }>;
    const forms = [projections._mercatorProjection, projections._verticalPerspectiveProjection].map((one): Form => ({ name: one.shaderVariantName, define: one.shaderDefine, prelude: one.shaderPreludeCode }));
    const from = variant.projectionShaderVariant;
    const to = forms.find(({ name }) => name !== from.name)!;
    const twin = gl.createProgram();
    for (const shader of gl.getAttachedShaders(program) ?? []) {
      const type = gl.getShaderParameter(shader, gl.SHADER_TYPE);
      const part = type === gl.VERTEX_SHADER ? "vertexSource" : "fragmentSource";
      const other = gl.createShader(type)!;
      gl.shaderSource(other, gl.getShaderSource(shader)!.replace(from.define, () => to.define).replace(from.prelude[part], () => to.prelude[part]));
      gl.compileShader(other);
      gl.attachShader(twin, other);
    }
    gl.linkProgram(twin);
    started.push({ twin, variant: { ...variant, projectionShaderVariant: to } });
  };

  /** One at a time, as the browser still needs a moment to hand each of them over. */
  const work = () => {
    working = false;
    if (map.isMoving() || !started.length) return;
    const [{ twin, variant }] = started;
    if (!parallel || gl.getProgramParameter(twin, parallel.COMPLETION_STATUS_KHR)) {
      started.shift();
      const made = own(variant).program;
      seen.add(made);
      draw(made);
      gl.deleteProgram(twin);
    }
    plan();
  };
  const plan = () => {
    if (working) return;
    working = true;
    setTimeout(work, 100);
  };
  map.on("idle", () => {
    found.splice(0).forEach(start);
    plan();
  });
}
