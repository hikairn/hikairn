import type { Map as MapLibre } from "maplibre-gl";

type Programs = MapLibre["painter"]["programCache"];
type Variant = Parameters<Programs["getProgram"]>[0];
type Program = ReturnType<Programs["getProgram"]>;
type Drawing = Parameters<Program["draw"]>;
type Form = Variant["projectionShaderVariant"];

/** A program that was used, what it drew last, and the same program for the other projection once it is being compiled. */
interface Used {
  program: Program;
  variant: Variant;
  drawing?: Drawing;
  twin?: { compiled: WebGLProgram; variant: Variant };
}

/**
 * Icons and dashed lines are rare, so the first one would come into view during a movement, and stop it while its program is prepared.
 * One of each is drawn as soon as the map is still, too faint to be seen, and taken away once both projections are ready for it.
 */
function drawRareKinds(map: MapLibre) {
  const { lng, lat } = map.getCenter();
  const shared = { source: "rare", minzoom: 0 } as const;
  const first = map.getLayersOrder().find((id) => map.getLayer(id)?.type === "symbol");
  map.addSource("rare", { type: "geojson", data: { type: "LineString", coordinates: [[lng, lat], [lng + 0.01, lat]] } });
  map.addLayer({ ...shared, id: "rare-line", type: "line", paint: { "line-dasharray": [5, 3], "line-opacity": 0.001 } }, first);
  map.addLayer({ ...shared, id: "rare-icon", type: "symbol", layout: { "icon-image": "parking_11", "icon-allow-overlap": true, "icon-ignore-placement": true }, paint: { "icon-opacity": 0.001 } }, first);
}

function forgetRareKinds(map: MapLibre) {
  if (!map.getSource("rare")) return;
  for (const id of ["rare-line", "rare-icon"]) if (map.getLayer(id)) map.removeLayer(id);
  map.removeSource("rare");
}

/**
 * MapLibre has each of its programs twice, for its flat map and for its globe, and only compiles the second one once a zoom reaches it, which
 * stops the page for a second. Here the other one is compiled beforehand, in the background, then handed over while the map is still.
 */
export function prepareProjections(map: MapLibre) {
  const { context, programCache } = map.painter;
  const { gl } = context;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const own = programCache.getProgram.bind(programCache);
  const seen = new WeakSet<Program>();
  let waiting: Used[] = [];
  let working = false;
  const [pixel, colour] = [gl.createFramebuffer(), gl.createRenderbuffer()];
  gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, pixel);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  programCache.getProgram = (variant) => {
    const program = own(variant);
    if (!seen.has(program)) {
      seen.add(program);
      const used: Used = { program, variant };
      waiting.push(used);
      program.draw = (...drawing) => {
        used.drawing = drawing;
        Object.getPrototypeOf(program).draw.apply(program, drawing);
      };
    }
    return program;
  };

  const compile = ({ program, variant }: Used) => {
    const projections = map.style.projection as unknown as Record<string, { shaderVariantName: string; shaderDefine: string; shaderPreludeCode: Form["prelude"] }>;
    const forms = [projections._mercatorProjection, projections._verticalPerspectiveProjection].map((one): Form => ({ name: one.shaderVariantName, define: one.shaderDefine, prelude: one.shaderPreludeCode }));
    const from = variant.projectionShaderVariant;
    const to = forms.find(({ name }) => name !== from.name)!;
    const compiled = gl.createProgram();
    for (const shader of gl.getAttachedShaders(program.program) ?? []) {
      const type = gl.getShaderParameter(shader, gl.SHADER_TYPE);
      const part = type === gl.VERTEX_SHADER ? "vertexSource" : "fragmentSource";
      const other = gl.createShader(type)!;
      gl.shaderSource(other, gl.getShaderSource(shader)!.replace(from.define, () => to.define).replace(from.prelude[part], () => to.prelude[part]));
      gl.compileShader(other);
      gl.attachShader(compiled, other);
    }
    gl.linkProgram(compiled);
    return { compiled, variant: { ...variant, projectionShaderVariant: to } };
  };

  /**
   * Graphics cards only finish a program when it first draws, and for the kind of numbers that it is given. So it repeats what the other one
   * drew, on a pixel that nobody sees.
   */
  const repeat = (program: Program, drawing: Drawing) => {
    const [, mode, depth, stencil, blending, cull, , , projection, , ...rest] = drawing;
    gl.bindFramebuffer(gl.FRAMEBUFFER, pixel);
    context.setDirty();
    context.viewport.set([0, 0, 1, 1]);
    // Its textures may be gone, and change nothing to the program.
    program.draw(context, mode, depth, stencil, blending, cull, null!, null!, projection, "beforehand", ...rest);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    context.setDirty();
  };

  /** One at a time, as the browser still needs a moment to hand each of them over. */
  const work = () => {
    working = false;
    if (map.isMoving()) return;
    if (!waiting.length) return forgetRareKinds(map);
    const ready = waiting.find(({ twin, drawing }) => twin && drawing?.[10].buffer && drawing[11].buffer && (!parallel || gl.getProgramParameter(twin.compiled, parallel.COMPLETION_STATUS_KHR)));
    if (ready) {
      const { program, drawing, twin } = ready;
      const made = own(twin!.variant);
      // When the map already changed its projection by itself, both are in use, and none is left to prepare.
      waiting = waiting.filter((used) => used !== ready && used.program !== made);
      delete (program as Partial<Program>).draw;
      delete (made as Partial<Program>).draw;
      seen.add(made);
      repeat(made, drawing!);
      gl.deleteProgram(twin!.compiled);
    }
    if (ready || waiting.some(({ twin }) => twin && parallel && !gl.getProgramParameter(twin.compiled, parallel.COMPLETION_STATUS_KHR))) plan();
  };
  const plan = () => {
    if (working) return;
    working = true;
    setTimeout(work, 100);
  };
  map.once("idle", () => drawRareKinds(map));
  map.on("idle", () => {
    for (const used of waiting) used.twin ??= compile(used);
    plan();
  });
}
