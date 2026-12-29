import type { Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import type { Ground } from "./Ground.ts";
import { createProgram } from "./programs.ts";
import { CORNERS, groundFragmentShader, groundVertexShader } from "./sceneShaders.ts";
import type { View } from "./view.ts";

/** Squares of the mesh across a quarter of a tile. */
const HALF = (CORNERS - 1) / 2;

/** Two triangles for each square, quarter after quarter: what lights them may be in four different places. */
const triangles = Uint16Array.from([0, 1, 2, 3].flatMap((quarter) => Array.from({ length: HALF * HALF }, (_, i) => {
  const [column, row] = [(quarter % 2) * HALF + (i % HALF), (quarter >> 1) * HALF + Math.floor(i / HALF)];
  const corner = row * CORNERS + column;
  return [corner, corner + CORNERS, corner + 1, corner + 1, corner + CORNERS, corner + CORNERS + 1];
}).flat()));
const QUARTER = triangles.length / 4;

/** Lays the map on the relief, already lit and seen through the air, so that no pixel is worked out twice. */
export class Drape {
  private gl: WebGL2RenderingContext;
  private map: MapLibre;
  private ground: Ground;
  private program: twgl.ProgramInfo;
  private mesh: WebGLVertexArrayObject;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, ground: Ground) {
    this.map = map;
    this.gl = gl;
    this.ground = ground;
    this.program = createProgram(gl, [groundVertexShader, groundFragmentShader(false)]);
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  draw({ origin }: View, uniforms: object) {
    const { gl, map, ground, program } = this;
    gl.useProgram(program.program);
    gl.bindVertexArray(this.mesh);
    gl.disable(gl.CULL_FACE);
    twgl.setUniforms(program, { ...uniforms, u_hanging: map.terrain.getSkirtLength(map.getZoom()) });
    for (const { tile, zoom, x, y, heights } of ground.surface.drawnTiles()) {
      const painted = tile.getRTT(0)?.texture.texture;
      if (!painted) continue;
      const size = 1 / 2 ** zoom;
      twgl.setUniforms(program, { u_tile: [x * size - origin[0], y * size - origin[1], size], u_ground: heights, u_painted: painted, u_pole: 0 });
      for (let quarter = 0; quarter < 4; quarter++) {
        twgl.setUniforms(program, { u_piece: ground.lightOf(zoom, x, y, quarter) });
        gl.drawElements(gl.TRIANGLES, QUARTER, gl.UNSIGNED_SHORT, quarter * QUARTER * triangles.BYTES_PER_ELEMENT);
      }
      for (const pole of [-1, 1]) {
        if (y !== (pole < 0 ? 0 : 2 ** zoom - 1)) continue;
        twgl.setUniforms(program, { u_piece: [0, 0, 1, -1], u_pole: pole });
        gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
}
