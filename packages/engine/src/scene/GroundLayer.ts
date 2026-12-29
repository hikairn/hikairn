import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Cover } from "./Cover.ts";
import type { Ground } from "./Ground.ts";
import type { CoverSource } from "./source.ts";

/** A layer of the map that draws the ground, or something on it. */
export abstract class GroundLayer implements CustomLayerInterface {
  abstract readonly id: string;
  abstract readonly renderingMode: "2d" | "3d";
  readonly type = "custom";
  protected readonly ground: Ground;
  protected map!: MapLibre;
  private gl?: WebGL2RenderingContext;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  /** A new style takes the layer away and puts it back, so what it made lasts as long as the map. */
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    if (this.gl === gl) return;
    this.gl = gl;
    this.prepare(gl);
    this.ground.wait();
  }

  /** Makes what the layer needs, once for each map. */
  protected abstract prepare(gl: WebGL2RenderingContext): void;
  abstract render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput): void;
}

/** One that draws the ground itself, with a colour laid on it or none. */
export abstract class SceneLayer extends GroundLayer {
  protected cover!: Cover;
  private covering: CoverSource | null = null;

  /** Lays a colour on the ground, or takes it away. */
  setCover(source: CoverSource | null) {
    this.covering = source;
    this.cover?.lay(source);
  }

  protected prepare(gl: WebGL2RenderingContext) {
    this.cover = new Cover(gl, () => this.map.triggerRepaint());
    this.cover.lay(this.covering);
  }

  prerender(_: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    this.ground.update(input);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    if (!this.ground.ready) return;
    // MapLibre leaves the picture of a tile as the target when it has just painted one.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    this.draw(gl, input);
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
  }

  /** Draws on the screen, over what is there. */
  protected abstract draw(gl: WebGL2RenderingContext, input: CustomRenderMethodInput): void;
}
