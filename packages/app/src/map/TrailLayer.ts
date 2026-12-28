import { distancesOf, type Limits, type Track, toTile } from "@rando/engine";
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import pLimit from "p-limit";
import * as twgl from "twgl.js";
import { type ColourMode, levelAt, ramp, unknownColour } from "../colours.ts";
import { hasExposure, layOut, POINT_SIZE } from "../data/lines.ts";
import { rating } from "../data/rating.ts";
import { RATING_ZOOM, TRAIL_ZOOM } from "../store.ts";
import { cameraGround, type Heights, reachOf, worldMetres, worldSize } from "./Heights.ts";
import type { Ground } from "./scene/Ground.ts";
import { fragmentShader, vertexShader } from "./trailShaders.ts";

const LAST_ZOOM = 14;
/** Tiles kept once out of view. */
const KEPT = 250;
/** Waiting time before a failed tile is asked again, in milliseconds. */
const RETRY = 5000;
/** Trails are moved this much towards the camera, so that the relief under them does not hide them. */
const PULL = 0.02;
const FLOATS = 4;

type Colour = [number, number, number];
const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Colour;
const COLOURS = [unknownColour, ...ramp].flatMap(toRgb);

/** Where the levels of each mode are in the packed number. */
const SHIFTS: Record<ColourMode, number> = { grade: 0, exposure: 3, slope: 6 };

interface Shape {
  data?: Float32Array;
  buffer?: WebGLBuffer;
  vertices?: twgl.VertexArrayInfo;
  /** Number of segments. */
  count: number;
}
interface Tile extends Shape {
  rated: boolean;
  exposed: boolean;
}
interface Place {
  zoom: number;
  x: number;
  y: number;
  shape: Shape;
  /** Part of the shape to show, from its west and north to its east and south. */
  clip: [number, number, number, number];
}

const WHOLE: Place["clip"] = [-Infinity, -Infinity, Infinity, Infinity];
const keyOf = (zoom: number, x: number, y: number) => `${zoom}/${x}/${y}`;

/**
 * Trails drawn over the relief. MapLibre paints lines on the ground, which stretches them on cliffs and close to the camera.
 * These keep the same width everywhere.
 */
export class TrailLayer implements CustomLayerInterface {
  readonly id = "trails";
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private program!: twgl.ProgramInfo;
  private heights: Heights;
  private ground: Ground;
  private tiles = new Map<string, Tile>();
  private wanted = new Set<string>();
  private queue = pLimit(8);
  private look: { colour: ColourMode; limits: Limits } = { colour: "grade", limits: { grade: 6, exposure: 4 } };
  private track: (Place & { shape: Shape }) | null = null;

  constructor(heights: Heights, ground: Ground) {
    this.heights = heights;
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.heights.start(map, gl);
    this.program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [vertexShader, fragmentShader]);
  }

  onRemove(_: MapLibre, gl: WebGL2RenderingContext) {
    for (const shape of [...this.tiles.values(), ...(this.track ? [this.track.shape] : [])]) this.free(gl, shape);
    this.tiles.clear();
    gl.deleteProgram(this.program.program);
  }

  setLook(colour: ColourMode, limits: Limits) {
    this.look = { colour, limits };
    this.map?.triggerRepaint();
  }

  /** Shows a route above the other trails. */
  setTrack(track?: Track) {
    if (track) {
      const [x, y] = toTile([track.points[0][0], track.points[0][1]], LAST_ZOOM).map(Math.floor);
      const distances = distancesOf(track);
      const levels = (i: number) => ({
        grade: levelAt(track, i, "grade", distances), exposure: levelAt(track, i, "exposure", distances), slope: levelAt(track, i, "slope", distances),
      });
      const data = layOut([{ points: track.points, distances, levels }], LAST_ZOOM, x, y);
      this.track = { zoom: LAST_ZOOM, x, y, clip: WHOLE, shape: { data, count: 0 } };
    } else this.track = null;
    this.map?.triggerRepaint();
  }

  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown() {
    const rated = [...this.wanted].map((key) => this.tiles.get(key)).filter((tile) => tile?.rated && tile.count);
    return !rated.length || rated.some((tile) => tile!.exposed);
  }

  prerender(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    if (this.map.getZoom() >= TRAIL_ZOOM) this.heights.update(this.map, gl, input);
  }

  render(gl: WebGL2RenderingContext, { fov, nearZ, farZ, modelViewProjectionMatrix: matrix }: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    if (zoom < TRAIL_ZOOM || !this.heights.areas.length) return;
    const places = this.places();
    const camera = cameraGround(this.map, fov);
    const world = worldSize(this.map);
    const pixelRatio = this.map.getPixelRatio();
    const metresPerPixel = worldMetres(this.map) / world;
    const context = gl as unknown as WebGLRenderingContext;

    gl.useProgram(this.program.program);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    twgl.setUniforms(this.program, {
      ...this.heights.uniforms(camera), ...this.ground.uniforms(camera),
      u_viewport: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      u_reach: reachOf(this.map, fov),
      u_pull: ((-2 * farZ * nearZ) / (farZ - nearZ)) * (1 / (1 - PULL) - 1),
      u_ramp: COLOURS, u_shift: SHIFTS[this.look.colour],
      // A power of two, so that dashes stay in place while zooming.
      u_dash: 2 ** Math.round(Math.log2(12 * metresPerPixel)),
      // They come in little by little from the zoom where they are loaded.
      u_minor: Math.min(1, Math.max(0, zoom - RATING_ZOOM) / 1.5),
    });

    const draw = ({ zoom: z, x, y, shape, clip }: Place) => {
      this.upload(gl, shape);
      if (!shape.vertices) return;
      const size = 1 / 2 ** z;
      // Relative to the tile, as positions in the whole world are too large for the graphics card.
      const place = Array.from(matrix);
      for (let row = 0; row < 4; row++) {
        place[12 + row] += (matrix[row] * x + matrix[4 + row] * y) * size * world;
        place[row] *= size * world;
        place[4 + row] *= size * world;
      }
      twgl.setUniforms(this.program, { u_matrix: place, u_tile: [x * size - camera[0], y * size - camera[1], size], u_clip: clip });
      twgl.setBuffersAndAttributes(context, this.program, shape.vertices);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
    };
    const drawAll = (shown: Place[], limits: Limits, edge: number, line: number) => {
      twgl.setUniforms(this.program, { u_limits: [limits.grade, limits.exposure] });
      for (const [width, isEdge] of [[edge, true], [line, false]] as const) {
        twgl.setUniforms(this.program, { u_width: width * pixelRatio, u_edge: isEdge });
        shown.forEach(draw);
      }
    };
    const grow = (far: number, near: number) => far + (near - far) * Math.min(1, (zoom - TRAIL_ZOOM) / 5);
    drawAll(places, this.look.limits, grow(1.6, 5.5), grow(0.8, 3));
    if (this.track) drawAll([this.track], { grade: 6, exposure: 4 }, 9, 5.5);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    this.forget(gl);
  }

  /** Tiles in view. While one loads, the closest one that covers it stands in. */
  private places(): Place[] {
    const ids = this.map.coveringTiles({ tileSize: 512, minzoom: TRAIL_ZOOM, maxzoom: LAST_ZOOM }).filter(({ canonical }) => canonical.z >= TRAIL_ZOOM);
    this.wanted = new Set(ids.map(({ canonical: { z, x, y } }) => keyOf(z, x, y)));
    return ids.flatMap(({ canonical: { z, x, y }, wrap }): Place[] => {
      const place = (zoom: number, px: number, py: number, clip = WHOLE): Place[] => {
        const shape = this.tiles.get(keyOf(zoom, px, py));
        return shape?.data || shape?.vertices ? [{ zoom, x: px + wrap * 2 ** zoom, y: py, shape, clip }] : [];
      };
      const own = place(z, x, y);
      if (own.length) return own;
      this.load(z, x, y);
      for (let up = 1; z - up >= TRAIL_ZOOM; up++) {
        const span = 2 ** up;
        const [left, top] = [(x % span) / span, (y % span) / span];
        const parent = place(z - up, Math.floor(x / span), Math.floor(y / span), [left, top, left + 1 / span, top + 1 / span]);
        if (parent.length) return parent;
      }
      return [0, 1, 2, 3].flatMap((i) => place(z + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    });
  }

  /** Shows the trails as soon as they are known, then with their ratings. */
  private load(zoom: number, x: number, y: number) {
    const key = keyOf(zoom, x, y);
    if (this.tiles.has(key)) return;
    const tile: Tile = { count: 0, rated: false, exposed: false };
    this.tiles.set(key, tile);
    this.queue(async () => {
      if (!this.wanted.has(key)) return void this.tiles.delete(key);
      const show = async (rated: boolean) => {
        const data = await rating.trailLines(zoom, x, y, rated);
        tile.data = data;
        tile.rated = rated;
        tile.exposed = data.some((value, i) => i % POINT_SIZE === POINT_SIZE - 1 && hasExposure(value));
        this.map.triggerRepaint();
      };
      await show(false);
      if (zoom >= RATING_ZOOM) await show(true);
    }).catch(() => setTimeout(() => {
      if (!tile.data && !tile.vertices) this.tiles.delete(key);
      this.map.triggerRepaint();
    }, RETRY));
  }

  private upload(gl: WebGL2RenderingContext, shape: Shape) {
    if (!shape.data) return;
    this.free(gl, shape);
    const context = gl as unknown as WebGLRenderingContext;
    const buffer = twgl.createBufferFromTypedArray(context, shape.data);
    const stride = POINT_SIZE * FLOATS;
    const column = (point: number, first = 0, numComponents = 4) =>
      ({ buffer, numComponents, type: gl.FLOAT, stride, offset: point * stride + first * FLOATS, divisor: 1 });
    // One instance per segment, which reads four points in a row.
    const attribs = { a_before: column(0), a_from: column(1), a_to: column(2), a_after: column(3), a_levels: column(1, 4, 1) };
    shape.buffer = buffer;
    shape.count = Math.max(0, shape.data.length / POINT_SIZE - 3);
    shape.vertices = twgl.createVertexArrayInfo(context, this.program, { numElements: 4, attribs });
    shape.data = undefined;
  }

  private free(gl: WebGL2RenderingContext, { buffer, vertices }: Shape) {
    if (buffer) gl.deleteBuffer(buffer);
    if (vertices?.vertexArrayObject) gl.deleteVertexArray(vertices.vertexArrayObject);
  }

  private forget(gl: WebGL2RenderingContext) {
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= KEPT) return;
      if (this.wanted.has(key) || (!tile.rated && !tile.vertices)) continue;
      this.free(gl, tile);
      this.tiles.delete(key);
    }
  }
}
