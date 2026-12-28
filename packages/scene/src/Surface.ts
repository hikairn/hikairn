import type { Map as MapLibre } from "maplibre-gl";
import type { ProgramInfo } from "twgl.js";
import { groundShader } from "./groundShaders.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** Sides of the squares that make a piece of relief, and pixels that MapLibre expects around them. */
const SQUARES = 128;
const BORDER = 2;
const SIZE = SQUARES + 1 + 2 * BORDER;
/** Width of a tile in the units of MapLibre. */
const EXTENT = 8192;

/** Heights are written as MapLibre reads them, on three bytes. */
const HEIGHTS = {
  u_terrain_dim: SQUARES,
  u_terrain_unpack: [256, 1, 1 / 256, 32768],
  // Each corner of a square falls on the middle of a pixel.
  u_terrain_matrix: [1 / EXTENT, 0, 0, 0, 0, 1 / EXTENT, 0, 0, 0, 0, 0, 0, 0.5 / SQUARES, 0.5 / SQUARES, 0, 1],
};

const heightsShader = `#version 300 es
precision highp float;
precision highp int;
out vec4 colour;
/** Width of the piece, and level of the relief with as many pixels as a tile of its zoom. */
uniform float u_size;
uniform int u_ownLevel;
${groundShader}

void main() {
  float height = groundHeight((gl_FragCoord.xy - ${(BORDER + 0.5).toFixed(1)}) / ${SQUARES.toFixed(1)} * u_size, u_ownLevel) + 32768.0;
  colour = vec4(floor(height / 256.0), mod(floor(height), 256.0), floor(fract(height) * 256.0), 255.0) / 255.0;
}`;

type Terrain = MapLibre["terrain"];

interface Heights {
  table: Table;
  /** State of the relief it was drawn from. */
  state: string;
}

/** The relief that is known, for whoever draws it. */
export interface Relief {
  finest: number;
  /** What the heights of a square of the world come from, given by its north west corner and its zoom, or `null` as long as some are not there. */
  stateOf: (place: readonly [number, number], zoom: number) => string | null;
  uniforms: (origin: readonly [number, number]) => object;
}

/**
 * MapLibre draws each piece of relief from its own file, so two pieces side by side do not meet while files are on their way.
 * This gives it the same heights as the trees, the trails and the light, which have no step anywhere.
 */
export class Surface {
  private gl: WebGL2RenderingContext;
  private map: MapLibre;
  private program: ProgramInfo;
  private drawn = new Map<string, Heights>();
  /** Tables of pieces that went out of view, for the next ones. */
  private spare: Table[] = [];
  private terrain?: Terrain;

  constructor(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.gl = gl;
    this.program = createSquareProgram(gl, heightsShader);
  }

  /** To call before the map is drawn. */
  draw(relief: Relief) {
    const { gl, drawn, map: { terrain } } = this;
    if (!terrain) return;
    this.lead(terrain);
    const left = new Set(drawn.keys());
    let changed = false;
    for (const { tileID } of terrain.tileManager.getRenderableTiles()) {
      const { canonical: { z, x, y }, wrap, key } = tileID;
      const size = 1 / 2 ** z;
      const place = [x * size + wrap, y * size] as const;
      const state = relief.stateOf(place, z);
      if (state === null) continue;
      left.delete(key);
      const heights = drawn.get(key) ?? { table: this.spare.pop() ?? createTable(gl, [SIZE, SIZE], { format: gl.RGBA8, filter: gl.NEAREST }), state: "" };
      drawn.set(key, heights);
      if (heights.state === state) continue;
      heights.state = state;
      changed = true;
      fillTable(gl, heights.table, this.program, { ...relief.uniforms(place), u_size: size, u_ownLevel: Math.max(relief.finest - z, 0) });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const key of left) {
      this.spare.push(drawn.get(key)!.table);
      drawn.delete(key);
    }
    if (!changed) return;
    // Names hidden by the relief are looked for again.
    this.map.painter.markTerrainDepthDirty();
    this.map.triggerRepaint();
  }

  /** Makes MapLibre read these heights. A new style may come with a new relief. */
  private lead(terrain: Terrain) {
    if (this.terrain === terrain) return;
    this.terrain = terrain;
    const usual = terrain.getTerrainData.bind(terrain);
    terrain.getTerrainData = (id) => {
      const heights = this.drawn.get(id.key);
      return { ...usual(id), ...(heights && { ...HEIGHTS, texture: heights.table.texture }) } as ReturnType<typeof usual>;
    };
  }
}
