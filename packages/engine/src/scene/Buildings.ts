import { cornerFrom, squareOf } from "@hikairn/engine";
import * as twgl from "twgl.js";
import { buildingFragmentShader, BUILDINGS_FAR, buildingVertexShader } from "./buildingShaders.ts";
import { createProgram } from "./programs.ts";
import { CORNER_SIZE, type BuildingShapes, type GroundSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";
import { sightOf, type View } from "./view.ts";

interface Shape {
  /** Until it is on the graphics card. */
  shapes?: BuildingShapes;
  vertices?: WebGLVertexArrayObject;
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
      turn: "buildings",
      // A town shows without them.
      standsIn: () => true,
      load: async ({ x, y }) => {
        const shapes = await source.buildings(x, y);
        return shapes && { shapes, buffers: [], count: 0 };
      },
      free: ({ vertices, buffers }) => {
        if (vertices) gl.deleteVertexArray(vertices);
        for (const buffer of buffers) gl.deleteBuffer(buffer);
      },
      ready: (shape) => {
        if (shape) this.upload(shape);
        ready();
      },
    });
    this.program = createProgram(gl, [buildingVertexShader, buildingFragmentShader]);
  }

  draw(view: View, all: object, range: readonly [number, number]) {
    const { gl, tiles } = this;
    const { origin, uniforms } = view;
    if (uniforms.u_reach * uniforms.u_meters > 2 * BUILDINGS_FAR) return;
    const size = 1 / 2 ** this.zoom;
    const sight = sightOf(view, range);
    const reach = Math.ceil(BUILDINGS_FAR / uniforms.u_meters / size);
    const [column, row] = origin.map((from, axis) =>
      Math.floor((from + uniforms.u_eyePlace[axis]) / size),
    );
    const wanted = squareOf(column - reach, row - reach, 2 * reach + 1)
      .map(([x, y]) => ({ zoom: this.zoom, x, y }))
      .filter(({ x, y }) => y >= 0 && y < 1 / size && sight([x * size, y * size], size) !== null);
    tiles.want(wanted);
    gl.useProgram(this.program.program);
    gl.disable(gl.CULL_FACE);
    twgl.setUniforms(this.program, all as Record<string, unknown>);
    for (const place of wanted) {
      const shape = tiles.get(place);
      if (!shape) continue;
      twgl.setUniforms(this.program, { u_tile: cornerFrom(origin, place) });
      gl.bindVertexArray(shape.vertices!);
      gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  private upload(shape: Shape) {
    const { gl } = this;
    const { corners, triangles } = shape.shapes!;
    const vertices = gl.createVertexArray();
    gl.bindVertexArray(vertices);
    const buffers = (
      [
        [gl.ARRAY_BUFFER, corners],
        [gl.ELEMENT_ARRAY_BUFFER, triangles],
      ] as const
    ).map(([target, content]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, content, gl.STATIC_DRAW);
      return buffer;
    });
    const stride = CORNER_SIZE * corners.BYTES_PER_ELEMENT;
    for (const [place, count, from] of [
      [0, 4, 0],
      [1, 3, 4],
    ]) {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(
        place,
        count,
        gl.SHORT,
        false,
        stride,
        from * corners.BYTES_PER_ELEMENT,
      );
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    Object.assign(shape, { shapes: undefined, vertices, buffers, count: triangles.length });
  }
}
