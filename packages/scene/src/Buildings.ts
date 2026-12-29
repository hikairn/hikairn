import { modulo } from "@rando/engine";
import * as twgl from "twgl.js";
import { buildingFragmentShader, BUILDINGS_FAR, buildingVertexShader } from "./buildingShaders.ts";
import { createProgram } from "./programs.ts";
import { BUILDINGS_ZOOM, CORNER_SIZE, type BuildingShapes, type GroundSource, RETRY } from "./source.ts";
import { squaresInView, type View } from "./view.ts";

/** Tiles that are remembered, at most, beside those in view. */
const REMEMBERED = 64;

interface Tile {
  /** Nothing until the answer, nor where there is no building. */
  drawn?: { vertices: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number };
}

/** Buildings in relief. */
export class Buildings {
  private gl: WebGL2RenderingContext;
  private source: GroundSource;
  private program: twgl.ProgramInfo;
  private tiles = new Map<string, Tile>();
  /** To call when more of them are there. */
  private ready: () => void;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, ready: () => void) {
    this.ready = ready;
    this.gl = gl;
    this.source = source;
    this.program = createProgram(gl, [buildingVertexShader, buildingFragmentShader]);
  }

  draw(view: View, all: object) {
    const { gl, tiles } = this;
    const { origin, uniforms } = view;
    if (uniforms.u_round || uniforms.u_reach * uniforms.u_metres > 2 * BUILDINGS_FAR) return;
    const size = 1 / 2 ** BUILDINGS_ZOOM;
    const wanted = squaresInView(view, size, BUILDINGS_FAR).map(([x, y]) => ({ key: `${x}/${y}`, x, y }));
    gl.useProgram(this.program.program);
    gl.disable(gl.CULL_FACE);
    twgl.setUniforms(this.program, all as Record<string, unknown>);
    for (const { key, x, y } of wanted) {
      const tile = tiles.get(key);
      if (!tile) {
        this.ask(key, x, y);
        continue;
      }
      // The last ones used are the last to be forgotten.
      tiles.delete(key);
      tiles.set(key, tile);
      if (!tile.drawn) continue;
      twgl.setUniforms(this.program, { u_tile: [x * size - origin[0], y * size - origin[1], size] });
      gl.bindVertexArray(tile.drawn.vertices);
      gl.drawElements(gl.TRIANGLES, tile.drawn.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
    for (const [key, { drawn }] of [...tiles].slice(0, Math.max(0, tiles.size - REMEMBERED - wanted.length))) {
      tiles.delete(key);
      if (!drawn) continue;
      gl.deleteVertexArray(drawn.vertices);
      for (const buffer of drawn.buffers) gl.deleteBuffer(buffer);
    }
  }

  private async ask(key: string, x: number, y: number) {
    const tile: Tile = {};
    this.tiles.set(key, tile);
    const across = 2 ** BUILDINGS_ZOOM;
    if (y < 0 || y >= across) return;
    try {
      const shapes = await this.source.buildings(modulo(x, across), y);
      if (!shapes || this.tiles.get(key) !== tile) return;
      tile.drawn = this.upload(shapes);
      this.ready();
    } catch {
      setTimeout(() => this.tiles.get(key) === tile && this.tiles.delete(key), RETRY);
    }
  }

  private upload({ corners, triangles }: BuildingShapes) {
    const { gl } = this;
    const vertices = gl.createVertexArray();
    gl.bindVertexArray(vertices);
    const buffers = ([[gl.ARRAY_BUFFER, corners], [gl.ELEMENT_ARRAY_BUFFER, triangles]] as const).map(([target, content]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, content, gl.STATIC_DRAW);
      return buffer;
    });
    const stride = CORNER_SIZE * corners.BYTES_PER_ELEMENT;
    for (const [place, count, from] of [[0, 4, 0], [1, 3, 4]]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, count, gl.SHORT, false, stride, from * corners.BYTES_PER_ELEMENT);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return { vertices, buffers, count: triangles.length };
  }
}
