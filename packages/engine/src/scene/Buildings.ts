import * as twgl from "twgl.js";
import { buildingFragmentShader, BUILDINGS_FAR, buildingVertexShader } from "./buildingShaders.ts";
import { createProgram } from "./programs.ts";
import { CORNER_SIZE, type BuildingShapes, type GroundSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";
import { sightOf, type View } from "./view.ts";

/** Tiles asked for at once. */
const ASKED = 8;

interface Shape {
  vertices: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  count: number;
}

/** Buildings in relief. */
export class Buildings {
  private gl: WebGL2RenderingContext;
  private program: twgl.ProgramInfo;
  private zoom: number;
  private tiles: Tiles<Shape>;

  constructor(gl: WebGL2RenderingContext, source: GroundSource, ready: () => void) {
    this.gl = gl;
    this.zoom = source.buildingsZoom;
    this.tiles = new Tiles<Shape>({
      atOnce: ASKED,
      load: async ({ x, y }) => {
        const shapes = await source.buildings(x, y);
        return shapes && this.upload(shapes);
      },
      free: ({ vertices, buffers }) => {
        gl.deleteVertexArray(vertices);
        for (const buffer of buffers) gl.deleteBuffer(buffer);
      },
      ready,
    });
    this.program = createProgram(gl, [buildingVertexShader, buildingFragmentShader]);
  }

  draw(view: View, all: object, range: readonly [number, number]) {
    const { gl, tiles } = this;
    const { origin, uniforms } = view;
    if (uniforms.u_reach * uniforms.u_metres > 2 * BUILDINGS_FAR) return;
    const size = 1 / 2 ** this.zoom;
    const sight = sightOf(view, range);
    const reach = Math.ceil(BUILDINGS_FAR / uniforms.u_metres / size);
    const across = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
    const [column, row] = origin.map((from, axis) => Math.floor((from + uniforms.u_eyePlace[axis]) / size));
    const wanted = across.flatMap((i) => across.map((j) => ({ zoom: this.zoom, x: column + i, y: row + j })))
      .filter(({ x, y }) => y >= 0 && y < 1 / size && sight([x * size, y * size], size) !== null);
    tiles.want(wanted);
    gl.useProgram(this.program.program);
    gl.disable(gl.CULL_FACE);
    twgl.setUniforms(this.program, all as Record<string, unknown>);
    for (const place of wanted) {
      const shape = tiles.get(place);
      if (!shape) continue;
      twgl.setUniforms(this.program, { u_tile: [place.x * size - origin[0], place.y * size - origin[1], size] });
      gl.bindVertexArray(shape.vertices);
      gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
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
