import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { Cover } from "./Cover.ts";
import type { Ground } from "./Ground.ts";
import { createProgram } from "./programs.ts";
import { flatVertexShader, groundFragmentShader } from "./sceneShaders.ts";
import type { CoverSource } from "./source.ts";
import { flatViewOf } from "./view.ts";

/** Gives the flat map the light, the contour lines and the cover of the ground in relief. MapLibre paints the map first, straight on the screen. */
export class FlatScene implements CustomLayerInterface {
  readonly id = "flat-scene";
  readonly type = "custom";
  readonly renderingMode = "2d";

  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private ground: Ground;
  private program!: twgl.ProgramInfo;
  /** The corners are worked out from their number. */
  private nothing!: WebGLVertexArrayObject;
  /** What MapLibre painted, as a shader cannot read the screen. */
  private painted!: WebGLTexture;
  private size = "";
  private cover?: Cover;
  private covering: CoverSource | null = null;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  /** Lays a colour on the ground, or takes it away. */
  setCover(source: CoverSource | null) {
    this.covering = source;
    this.cover?.lay(source);
  }

  /** A new style takes the layer away and puts it back, so what it made lasts as long as the map. */
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    if (this.gl === gl) return;
    this.gl = gl;
    this.program = createProgram(gl, [flatVertexShader, groundFragmentShader(true)]);
    this.nothing = gl.createVertexArray();
    this.cover = new Cover(gl, () => map.triggerRepaint());
    this.cover.lay(this.covering);
    this.ground.wait();
  }

  prerender(_: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    this.ground.update(input);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { map, ground, program } = this;
    if (!ground.ready) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.readScreen(gl);
    const view = flatViewOf(map, input);
    const { origin } = view;
    gl.useProgram(program.program);
    gl.bindVertexArray(this.nothing);
    for (const test of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(test);
    twgl.setUniforms(program, { ...ground.uniforms(origin), ...view.uniforms, ...this.cover!.look(view, map.getZoom()), u_painted: this.painted });
    for (const { zoom, x, y } of ground.surface.tiles) {
      const size = 1 / 2 ** zoom;
      twgl.setUniforms(program, { u_tile: [x * size - origin[0], y * size - origin[1], size] });
      for (let quarter = 0; quarter < 4; quarter++) {
        twgl.setUniforms(program, { u_quarter: [quarter % 2, quarter >> 1], u_piece: ground.lightOf(zoom, x, y, quarter) });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
  }

  private readScreen(gl: WebGL2RenderingContext) {
    const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const size = `${width}/${height}`;
    if (size !== this.size) {
      gl.deleteTexture(this.painted);
      this.painted = twgl.createTexture(gl, { width, height, internalFormat: gl.RGBA8, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE });
      this.size = size;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.painted);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
