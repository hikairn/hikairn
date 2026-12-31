import {
  cornerFrom,
  float,
  isIn,
  type Place,
  SEA_LEVEL,
  TERRARIUM,
  terrariumShader,
  TILE_SIZE,
} from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import type { ProgramInfo } from "twgl.js";
import { groundShader } from "./groundShaders.ts";
import { giveRelief, type Known, placeOf, SQUARES, type Terrain } from "./MapRelief.ts";
import { createList, createTable, fillList, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";

/** Pixels that MapLibre expects around the squares of a tile. */
export const BORDER = 2;
/** Squares across a tile for MapLibre, which only looks for what hides names. */
const COARSE = 32;
/** Width of a tile in the units of MapLibre. */
const EXTENT = 8192;

/** Most squares across a tile of names, which can be far wider than those of the ground on it. */
const MOST = 512;

const squaresOf = ({ size: [size] }: Table) => size - 1 - 2 * BORDER;

/** Heights as MapLibre reads them, on three bytes. */
function readFrom(table: Table) {
  const squares = squaresOf(table);
  // Each corner of a square falls on the middle of a pixel.
  const [scale, middle] = [1 / EXTENT, 0.5 / squares];
  return {
    texture: table.texture,
    u_terrain_dim: squares,
    u_terrain_unpack: TERRARIUM,
    u_terrain_matrix: [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 0, 0, middle, middle, 0, 1],
  };
}

/** Level of the relief with as many pixels as a tile. */
const levelOf = (finest: number, zoom: number) => Math.max(finest - zoom, 0);

/**
 * Finds the ground as it is drawn, to lay something on it: flat between three corners, so above or
 * below the relief that they were read from.
 */
export const surfaceShader = `
/** Column, row and zoom of each tile that is drawn, then the level that its heights come from. */
uniform highp isampler2D u_drawnTiles;

/**
 * Height at a place, which is also given by its tile and its part of it. Changes the level to the
 * one that is drawn there.
 */
float drawnHeight(vec2 place, ivec3 tile, vec2 part, inout int level) {
  for (int i = 0; i < textureSize(u_drawnTiles, 0).x; i++) {
    ivec4 drawn = texelFetch(u_drawnTiles, ivec2(i, 0), 0);
    int finer = drawn.z - tile.z;
    // Whole numbers first, as the place in the world is too long a number for the graphics card.
    vec2 inside = finer < 0
      ? (part + vec2(tile.xy - (drawn.xy << -finer))) * exp2(float(finer))
      : part * exp2(float(finer)) - vec2(drawn.xy - (tile.xy << finer));
    if (any(lessThan(inside, vec2(0.0))) || any(greaterThan(inside, vec2(1.0)))) continue;
    level = drawn.w;
    inside *= ${float(SQUARES)};
    vec2 rest = inside - min(floor(inside), ${float(SQUARES - 1)});
    // The squares are cut from their north east to their south west.
    bool south = rest.x + rest.y > 1.0;
    vec3 shares = south ? vec3(1.0 - rest.y, 1.0 - rest.x, rest.x + rest.y - 1.0)
      : vec3(rest, 1.0 - rest.x - rest.y);
    float height = 0.0;
    for (int corner = 0; corner < 3; corner++) {
      vec2 at = corner == 0 ? vec2(1.0, 0.0) : corner == 1 ? vec2(0.0, 1.0) : vec2(south);
      height += shares[corner]
        * groundHeight(place + (at - rest) / ${float(SQUARES)} * exp2(-float(drawn.z)), level);
    }
    return height;
  }
  return groundHeight(place, level);
}`;

interface Heights {
  table: Table;
  /** State of the relief it was drawn from. */
  state: string;
}

/** The relief that is known, for whoever draws it. */
export interface ReliefShown {
  finest: number;
  /** What the heights of a tile come from, or `null` as long as nothing is known there. */
  stateOf: (tile: { key: string }) => string | null;
  uniforms: (origin: readonly [number, number]) => object;
}

/**
 * Fills a table with heights, given by a formula from the `place` in the world, the `part` of the
 * tile and the `level` of the relief.
 */
const heightsShader = (height: string) => `#version 300 es
precision highp float;
precision highp int;
out vec4 color;
/**
 * Column, row and zoom of the tile, its width, the squares across it, and level of the relief with
 * as many pixels as a tile of its zoom.
 */
uniform ivec3 u_tile;
uniform float u_size;
uniform float u_squares;
uniform int u_ownLevel;
${groundShader}
${surfaceShader}
${terrariumShader}

void main() {
  vec2 part = (gl_FragCoord.xy - ${float(BORDER + 0.5)}) / u_squares;
  vec2 place = part * u_size;
  int level = u_ownLevel;
  color = colorOf(${height});
}`;

/**
 * Heights at the corners of each tile of the map, from the same relief as the trails and the light.
 * MapLibre would read those of each tile in its own file, so two tiles side by side would not meet
 * while files are on their way.
 */
export class Surface {
  private gl: WebGL2RenderingContext;
  private map: MapLibre;
  /** What finds the heights of the ground, then those of what lies on it. */
  private programs: Record<"ground" | "named", ProgramInfo>;
  /** Tiles that the map shows. */
  tiles: (Place & { key: string })[] = [];
  private drawn = new Map<string, Heights>();
  /** Heights of the tiles that only hold names and icons, by what they were drawn from. */
  private named = new Map<string, Heights>();
  private known: Known;
  /** Tables of pieces that went out of view, for the next ones. */
  private spare: Table[] = [];
  private terrain?: Terrain;
  /** The tiles that are drawn, for the shaders. */
  private list: WebGLTexture;
  private listed = "";
  /** For a tile whose relief is not there yet. */
  private flat: Table;
  /** Draws the depth of the ground, which hides the names behind it. */
  private drawDepth?: () => void;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, known: Known) {
    this.map = map;
    this.known = known;
    this.gl = gl;
    this.programs = {
      ground: createSquareProgram(gl, heightsShader("groundHeight(place, level)")),
      named: createSquareProgram(gl, heightsShader("drawnHeight(place, u_tile, part, level)")),
    };
    this.list = createList(gl);
    this.flat = this.createHeights();
    gl.clearBufferfv(gl.COLOR, 0, SEA_LEVEL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // MapLibre would do it first, while the tiles that have just come are still flat, and names
    // would flash through the mountains.
    const { painter } = map;
    const usual = painter.maybeDrawDepth.bind(painter);
    painter.maybeDrawDepth = (context) => {
      this.drawDepth = () => usual(context);
    };
  }

  /** To call once the tiles have their heights. */
  hideNames() {
    this.map.painter.context.setDirty();
    this.drawDepth?.();
    this.drawDepth = undefined;
  }

  private createHeights(squares = SQUARES) {
    const size = squares + 1 + 2 * BORDER;
    return createTable(this.gl, [size, size], { format: this.gl.RGBA8, filter: this.gl.NEAREST });
  }

  /** Finds the tiles of the view, to call at each picture. The flat map has none of its own. */
  look() {
    const {
      map,
      map: { terrain },
    } = this;
    const ids = terrain
      ? terrain.tileManager.getRenderableTiles().map(({ tileID }) => tileID)
      : map.coveringTiles({ tileSize: TILE_SIZE, minzoom: 0, maxzoom: map.getMaxZoom() });
    // The list stays the same one as long as nothing changes, for those who work something out of
    // it.
    if (
      terrain === this.terrain &&
      ids.length === this.tiles.length &&
      ids.every(({ key }, i) => key === this.tiles[i].key)
    )
      return;
    if (terrain && terrain !== this.terrain) this.lead(terrain);
    this.terrain = terrain;
    this.tiles = ids.map((id) => ({ key: id.key, ...placeOf(id) }));
  }

  /**
   * The same with what draws them in relief: the one of the map, which holds what is painted on it,
   * and their heights.
   */
  drawnTiles() {
    const { tileManager } = this.map.terrain;
    return this.tiles.map((place) => ({
      ...place,
      mapTile: tileManager.getTileByID(place.key),
      heights: (this.drawn.get(place.key)?.table ?? this.flat).texture,
    }));
  }

  /** To call before the map is drawn, each time that the tiles or the relief change. */
  draw(relief: ReliefShown) {
    const { gl, drawn } = this;
    if (!this.terrain) return;
    this.tell(relief.finest);
    const left = new Set(drawn.keys());
    let changed = false;
    for (const tile of this.tiles) {
      const { key } = tile;
      const state = relief.stateOf(tile);
      if (state === null) continue;
      left.delete(key);
      const heights = drawn.get(key) ?? {
        table: this.spare.pop() ?? this.createHeights(),
        state: "",
      };
      drawn.set(key, heights);
      if (heights.state === state) continue;
      heights.state = state;
      changed = true;
      this.fill(heights.table, "ground", tile, relief);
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

  /**
   * Lays names and icons on the ground that is drawn, whatever tiles they come in. To call after
   * it, before each picture.
   */
  drawNamed(relief: ReliefShown) {
    const { gl, map, drawn, named, terrain } = this;
    if (!terrain) return;
    const ids = Object.values(map.style.tileManagers)
      .filter((manager) => manager !== terrain.tileManager.tileManager)
      .flatMap((manager) => manager.getVisibleCoordinates(true));
    const wanted = new Map(
      ids.filter(({ key }) => !drawn.has(key)).map((id) => [id.key, placeOf(id)]),
    );
    for (const [key, { table }] of named) if (!wanted.has(key)) this.forget(key, table);
    for (const [key, tile] of wanted) {
      const ground = this.tiles.filter((other) => isIn(other, tile) || isIn(tile, other));
      const state = ground.map((other) => `${other.key}:${relief.stateOf(other)}`).join();
      const before = named.get(key);
      if (before?.state === state) continue;
      // As fine as the finest ground on it.
      const finest = Math.max(tile.zoom, ...ground.map(({ zoom }) => zoom));
      const squares = Math.min(SQUARES * 2 ** (finest - tile.zoom), MOST);
      const fits = before && squaresOf(before.table) === squares;
      if (before && !fits) this.forget(key, before.table);
      const table = fits ? before.table : this.createHeights(squares);
      this.fill(table, "named", tile, relief);
      named.set(key, { state, table });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private fill(table: Table, kind: keyof typeof this.programs, tile: Place, relief: ReliefShown) {
    const [x, y, size] = cornerFrom([0, 0], tile);
    fillTable(this.gl, table, this.programs[kind], {
      ...relief.uniforms([x, y]),
      ...this.uniforms,
      u_tile: [tile.x, tile.y, tile.zoom],
      u_size: size,
      u_squares: squaresOf(table),
      u_ownLevel: levelOf(relief.finest, tile.zoom),
    });
  }

  private forget(key: string, { texture, framebuffer }: Table) {
    this.gl.deleteTexture(texture);
    this.gl.deleteFramebuffer(framebuffer);
    this.named.delete(key);
  }

  /** What the shader of the surface needs. */
  get uniforms() {
    return { u_drawnTiles: this.list };
  }

  private tell(finest: number) {
    const { tiles } = this;
    const listed = `${finest}/${tiles.map(({ key }) => key)}`;
    if (!tiles.length || listed === this.listed) return;
    this.listed = listed;
    fillList(
      this.gl,
      this.list,
      Int32Array.from(tiles.flatMap(({ zoom, x, y }) => [x, y, zoom, levelOf(finest, zoom)])),
    );
  }

  /**
   * Makes MapLibre read these heights, and leave the ground to the scene. A new style may come with
   * a new relief.
   */
  private lead(terrain: Terrain) {
    terrain.meshSize = COARSE;
    // It keeps the meshes that it made for its first picture.
    for (const mesh of Object.values(terrain._meshCache)) mesh.destroy();
    terrain._meshCache = {};
    // MapLibre draws the tiles of this list on the relief, once it has painted them. The list stays
    // empty.
    Object.defineProperty(this.map.painter.renderToTexture, "_rttTiles", {
      get: () => [],
      set: () => {},
    });
    const usual = terrain.getTerrainData;
    // Without tiles of its own, MapLibre sends nothing to the graphics card.
    const bare: Terrain = Object.create(terrain, {
      tileManager: { value: { getSourceTile: () => undefined } },
    });
    terrain.getTerrainData = (id) => {
      const { table } = this.drawn.get(id.key) ?? this.named.get(id.key) ?? { table: this.flat };
      return Object.assign(usual.call(bare, id), readFrom(table));
    };
    giveRelief(terrain, this.known);
  }
}
