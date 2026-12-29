import { distancesOf, fromTile, type LonLat, modulo, type Track, toTile, worldMetres } from "@rando/engine";
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import pLimit from "p-limit";
import * as twgl from "twgl.js";
import { type ColourMode, levelAt, ramp, unknownColour } from "../colours.ts";
import { hasExposure, LAST_ZOOM, layOut, type Levels, type Line, POINT_SIZE } from "../data/lines.ts";
import { rating } from "../data/rating.ts";
import type { Hike } from "../data/hikes.ts";
import { RATING_ZOOM, TRAIL_ZOOM } from "../store.ts";
import { createProgram, type Ground, reachOf, RETRY, sightOf, toRgb, viewOf, worldSize } from "@rando/scene";
import { GONE, workedOutUpTo } from "./distance.ts";
import { EDGES_GONE, fragmentShader, nothingShader, POINT_VALUES, pointShader, vertexShader } from "./trailShaders.ts";

/** Zoom of the first tiles, which are also used from further away. */
const FIRST_ZOOM = 10;
/** Tiles kept once out of view. */
const KEPT = 250;
const FLOATS = 4;
/** Hikes are a band of ink under the trails that they follow. */
const BAND: Levels = { grade: -1, exposure: -1, slope: -1, band: true };
/** Tiles whose ground is read again in a picture, at most. It changes at each picture while the relief comes in. */
const READ_AGAIN = 4;
/** Metres above and below the centre of the view between which the ground may be. */
const RELIEF = 5000;

const COLOURS = [unknownColour, ...ramp].flatMap(toRgb);

/** Where the levels of each mode are in the packed number. */
const SHIFTS: Record<ColourMode, number> = { grade: 0, exposure: 3, slope: 6 };

interface Shape {
  data?: Float32Array;
  /** The points, then the ground at each of them. */
  buffers: WebGLBuffer[];
  points?: twgl.VertexArrayInfo;
  segments?: twgl.VertexArrayInfo;
  /** Number of segments. */
  count: number;
  /** Which ground was read for them, and in which picture. */
  read?: { ground: string; at: number };
}
interface Tile {
  shape: Shape;
  /** What was asked for: the trails as they are mapped, or rated from the tiles of a zoom. Then what is there. */
  asked: Set<number | null>;
  from?: number | null;
  /** Its points, to find the one that is pointed at. */
  points?: Float32Array;
  exposed: boolean;
}
interface Place {
  zoom: number;
  x: number;
  y: number;
  shape: Shape;
  /** Part of the shape to show, from its west and north to its east and south. */
  clip: [number, number, number, number];
  /** How far it starts, the centre of the view being at 1. */
  away: number;
}
/** How far a tile starts, or nothing where it is out of view. */
type Distance = (zoom: number, x: number, y: number) => number | null;

const WHOLE: Place["clip"] = [-Infinity, -Infinity, Infinity, Infinity];
/** Lines that belong to no tile. */
function placeOf(lines: Line[]): Place | null {
  if (!lines.length) return null;
  const [[lon, lat]] = lines[0].points;
  const [x, y] = toTile([lon, lat], LAST_ZOOM).map(Math.floor);
  return { zoom: LAST_ZOOM, x, y, clip: WHOLE, away: 0, shape: { data: layOut(lines, LAST_ZOOM, x, y), buffers: [], count: 0 } };
}

const bandOf = (hikes: Hike[]) => hikes.flatMap(({ lines }) => lines.map(({ points }): Line => ({ points, levels: () => BAND })));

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
  private gl?: WebGL2RenderingContext;
  private program!: twgl.ProgramInfo;
  private pointProgram!: twgl.ProgramInfo;
  private ground: Ground;
  private tiles = new Map<string, Tile>();
  private wanted = new Set<string>();
  private queue = pLimit(8);
  private look: { colour: ColourMode; ink: string } = { colour: "grade", ink: "#000000" };
  private track: Place | null = null;
  private hikes: Place | null = null;
  private pointed: Place | null = null;
  /** Shapes that are no longer shown. */
  private old: Shape[] = [];
  private pictures = 0;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    // A new style takes the layer away and puts it back, so what it made lasts as long as the map.
    if (this.gl === gl) return;
    this.gl = gl;
    this.program = createProgram(gl, [vertexShader, fragmentShader]);
    this.pointProgram = createProgram(gl, [pointShader, nothingShader], Object.keys(POINT_VALUES));
    this.tiles.clear();
  }

  setLook(colour: ColourMode, ink: string) {
    this.look = { colour, ink };
    this.map?.triggerRepaint();
  }

  /** Shows a route above the other trails. */
  setTrack(track?: Track) {
    const distances = track && distancesOf(track);
    this.replace("track", track ? [{ points: track.points, distances, levels: (i) => ({
      grade: levelAt(track, i, "grade", distances!), exposure: levelAt(track, i, "exposure", distances!), slope: levelAt(track, i, "slope", distances!),
    }) }] : []);
  }

  /** Shows which trails belong to a hike. */
  setHikes(hikes: Hike[]) {
    this.replace("hikes", bandOf(hikes));
  }

  /** The same, more strongly, for those under the pointer. */
  setPointed(hikes: Hike[]) {
    this.replace("pointed", bandOf(hikes));
  }

  private replace(part: "track" | "hikes" | "pointed", lines: Line[]) {
    const before = this[part];
    if (before) this.old.push(before.shape);
    this[part] = placeOf(lines);
    this.map?.triggerRepaint();
  }

  /** Closest point of the trails that are drawn, up to some metres from a place. */
  nearest(place: LonLat, within: number): LonLat | null {
    let found: { x: number; y: number; zoom: number } | null = null;
    let closest = within / worldMetres(place[1]);
    for (const key of this.wanted) {
      const { points } = this.tiles.get(key) ?? {};
      if (!points) continue;
      const [zoom, column, row] = key.split("/").map(Number);
      const scale = 2 ** zoom;
      const [px, py] = toTile(place, zoom);
      const [x, y] = [px - column, py - row];
      if (Math.max(-x, x - 1, -y, y - 1) > closest * scale) continue;
      for (let from = 0; from + POINT_SIZE < points.length; from += POINT_SIZE) {
        const to = from + POINT_SIZE;
        if (points[from + 3] < 0 || points[from + 3] !== points[to + 3]) continue;
        const [east, south] = [points[to] - points[from], points[to + 1] - points[from + 1]];
        const share = Math.min(1, Math.max(0, ((x - points[from]) * east + (y - points[from + 1]) * south) / (east * east + south * south || 1)));
        const [atX, atY] = [points[from] + share * east, points[from + 1] + share * south];
        const away = Math.hypot(atX - x, atY - y) / scale;
        if (away < closest) [closest, found] = [away, { x: column + atX, y: row + atY, zoom }];
      }
    }
    return found && fromTile([found.x, found.y], found.zoom);
  }

  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown() {
    const rated = [...this.wanted].map((key) => this.tiles.get(key)).filter((tile) => tile?.from && tile.shape.count);
    return !rated.length || rated.some((tile) => tile!.exposed);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    if ((zoom < TRAIL_ZOOM && !this.track) || !this.ground.ready) return;
    const { fov, nearZ, farZ } = input;
    const view = viewOf(this.map, input);
    const { origin, uniforms } = view;
    const inSight = sightOf(view);
    const reach = reachOf(this.map, fov);
    const places = this.places((zoom, x, y) => {
      const size = 1 / 2 ** zoom;
      if (!inSight([x * size, y * size], size)) return null;
      const [east, south, up, ahead] = [3, 7, 11, 15].map((i) => uniforms.u_toFlat[i]);
      const middle = east * ((x + 0.5) * size - origin[0]) + south * ((y + 0.5) * size - origin[1]) + (up * uniforms.u_groundHeight) / uniforms.u_metres + ahead;
      return (middle - Math.hypot(east, south) * size * Math.SQRT1_2 - (Math.abs(up) * RELIEF) / uniforms.u_metres) / reach;
    });
    const pixelRatio = this.map.getPixelRatio();
    const metresPerPixel = worldMetres(this.map.getCenter().lat) / worldSize(this.map.getZoom());
    const context = gl as unknown as WebGLRenderingContext;
    const seen = { ...this.ground.uniforms(origin), ...uniforms, ...this.ground.sky, u_eyeReach: reach };

    this.readGround(gl, [...places, ...[this.hikes, this.pointed, this.track].filter((place) => place !== null)]);
    gl.useProgram(this.program.program);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    twgl.setUniforms(this.program, {
      ...seen,
      u_viewport: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      u_depth: (-2 * farZ * nearZ) / (farZ - nearZ),
      u_ramp: COLOURS, u_ink: toRgb(this.look.ink), u_shift: SHIFTS[this.look.colour],
      // A power of two, so that dashes stay in place while zooming.
      u_dash: 2 ** Math.round(Math.log2(12 * metresPerPixel)),
      // They come in little by little from the zoom where they are loaded.
      u_shown: Math.min(1, Math.max(0, zoom - TRAIL_ZOOM)),
    });

    const draw = ({ zoom, x, y, shape, clip }: Place) => {
      if (!shape.segments) return;
      const size = 1 / 2 ** zoom;
      twgl.setUniforms(this.program, { u_clip: clip, u_tile: [x * size - origin[0], y * size - origin[1], size] });
      twgl.setBuffersAndAttributes(context, this.program, shape.segments);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
    };
    const drawAll = (shown: Place[], edge: number, line: number) => {
      for (const [width, isEdge] of [[edge, true], [line, false]] as const) {
        if (!width) continue;
        twgl.setUniforms(this.program, { u_width: width * pixelRatio, u_edge: isEdge });
        for (const place of shown) if (place.away < (isEdge ? EDGES_GONE : GONE)) draw(place);
      }
    };
    const grow = (far: number, near: number) => far + (near - far) * Math.min(1, Math.max(0, zoom - FIRST_ZOOM) / 5);
    if (this.hikes) drawAll([this.hikes], 0, grow(2.2, 7.5));
    if (this.pointed) drawAll([this.pointed], 0, grow(6, 14));
    drawAll(places, grow(1.6, 5.5), grow(0.8, 3));
    if (this.track) {
      twgl.setUniforms(this.program, { u_shown: 1 });
      drawAll([this.track], 9, 5.5);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
    this.forget(gl);
  }

  /** Reads the ground at the points of new tiles, then of those that were read the longest ago among those where it has changed since. */
  private readGround(gl: WebGL2RenderingContext, places: Place[]) {
    this.pictures++;
    const { version } = this.ground;
    const stale = places.map((place) => {
      this.upload(gl, place.shape);
      const level = this.ground.levelAt(place.away);
      return { ...place, level, ground: `${version}/${level}` };
    }).filter(({ shape, ground }) => shape.points && shape.read?.ground !== ground)
      .sort((a, b) => (a.shape.read?.at ?? 0) - (b.shape.read?.at ?? 0));
    const due = stale.filter(({ shape }, i) => !shape.read || i < READ_AGAIN);
    if (due.length < stale.length) this.map.triggerRepaint();
    if (!due.length) return;
    gl.useProgram(this.pointProgram.program);
    gl.enable(gl.RASTERIZER_DISCARD);
    for (const { zoom, x, y, shape, level, ground } of due) {
      const size = 1 / 2 ** zoom;
      // Relative to the tile itself, so that it holds wherever the camera goes.
      twgl.setUniforms(this.pointProgram, { ...this.ground.uniforms([x * size, y * size]), u_tile: [0, 0, size], u_ownLevel: level });
      twgl.setBuffersAndAttributes(gl as unknown as WebGLRenderingContext, this.pointProgram, shape.points!);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, shape.buffers[1]);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, shape.points!.numElements);
      gl.endTransformFeedback();
      shape.read = { ground, at: this.pictures };
    }
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.disable(gl.RASTERIZER_DISCARD);
  }

  /** Trails on the tiles of the ground, up to where they are gone. While some load, the closest ones that cover the same place stand in. */
  private places(distance: Distance): Place[] {
    const rated = workedOutUpTo(this.map.getZoom());
    type Square = Pick<Place, "zoom" | "x" | "y" | "away">;
    /** Tiles too coarse to be rated are split where ratings show. */
    const split = (zoom: number, x: number, y: number): Square[] => {
      const away = distance(zoom, x, y);
      if (away === null || away >= GONE) return [];
      if (zoom >= FIRST_ZOOM && (zoom >= RATING_ZOOM || away >= rated)) return [{ zoom, x, y, away }];
      return [0, 1, 2, 3].flatMap((i) => split(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    };
    const nameOf = (zoom: number, x: number, y: number) => keyOf(zoom, modulo(x, 2 ** zoom), y);
    const squares = new Map(this.ground.surface.tiles().filter(({ zoom }) => zoom >= FIRST_ZOOM - 1).map(({ zoom, x, y }) => {
      const up = Math.max(zoom - LAST_ZOOM, 0);
      const square = [zoom - up, x >> up, y >> up] as const;
      return [keyOf(...square), square];
    }));
    const tiles = [...squares.values()].flatMap((square) => split(...square));
    this.wanted = new Set(tiles.map(({ zoom, x, y }) => nameOf(zoom, x, y)));
    return tiles.flatMap(({ zoom, x, y, away }): Place[] => {
      const place = (zoom: number, x: number, y: number, clip = WHOLE): Place[] => {
        const shape = this.tiles.get(nameOf(zoom, x, y))?.shape;
        return shape?.data || shape?.segments ? [{ zoom, x, y, shape, clip, away }] : [];
      };
      this.load(zoom, modulo(x, 2 ** zoom), y, zoom >= RATING_ZOOM && away < rated);
      const own = place(zoom, x, y);
      if (own.length) return own;
      for (let up = 1; zoom - up >= FIRST_ZOOM; up++) {
        const span = 2 ** up;
        const [left, top] = [modulo(x, span) / span, (y % span) / span];
        const parent = place(zoom - up, x >> up, y >> up, [left, top, left + 1 / span, top + 1 / span]);
        if (parent.length) return parent;
      }
      return [0, 1, 2, 3].flatMap((i) => place(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    });
  }

  /** Shows the trails as soon as they are known, then with their ratings where they are wanted. From afar, only a drop needs the finest relief. */
  private load(zoom: number, x: number, y: number, withRatings: boolean) {
    const key = keyOf(zoom, x, y);
    const tile: Tile = this.tiles.get(key) ?? { shape: { buffers: [], count: 0 }, asked: new Set(), exposed: false };
    this.tiles.set(key, tile);
    for (const from of withRatings ? [null, this.look.colour === "exposure" ? LAST_ZOOM : zoom] : [null]) {
      if (tile.asked.has(from)) continue;
      tile.asked.add(from);
      this.queue(async () => {
        if (!this.wanted.has(key)) return void tile.asked.delete(from);
        const data = await rating.trailLines(zoom, x, y, from);
        if ((tile.from ?? 0) > (from ?? 0)) return;
        tile.shape.data = data;
        Object.assign(tile, { points: data, from, exposed: data.some((value, i) => i % POINT_SIZE === POINT_SIZE - 1 && hasExposure(value)) });
        this.map.triggerRepaint();
      }).catch(() => setTimeout(() => {
        tile.asked.delete(from);
        this.map.triggerRepaint();
      }, RETRY));
    }
  }

  private upload(gl: WebGL2RenderingContext, shape: Shape) {
    if (!shape.data) return;
    this.free(gl, shape);
    const context = gl as unknown as WebGLRenderingContext;
    const points = shape.data.length / POINT_SIZE;
    const values = POINT_VALUES.p_ground + POINT_VALUES.p_received;
    const buffers = [twgl.createBufferFromTypedArray(context, shape.data), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ARRAY_BUFFER, points * values * FLOATS, gl.STATIC_COPY);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    // One instance for each segment, which reads the points around it.
    const column = (from: 0 | 1, point: number, first: number, numComponents = 4, divisor = 1) => {
      const stride = [POINT_SIZE, values][from] * FLOATS;
      return { buffer: buffers[from], numComponents, type: gl.FLOAT, stride, offset: point * stride + first * FLOATS, divisor };
    };
    const place = (point: number) => column(0, point, 0);
    const ground = (point: number) => column(1, point, 0, POINT_VALUES.p_ground);
    const received = (point: number) => column(1, point, POINT_VALUES.p_ground, POINT_VALUES.p_received);
    shape.buffers = buffers;
    shape.count = Math.max(0, points - 3);
    shape.points = twgl.createVertexArrayInfo(context, this.pointProgram, { numElements: points, attribs: { a_point: column(0, 0, 0, 4, 0) } });
    shape.segments = twgl.createVertexArrayInfo(context, this.program, {
      numElements: 4,
      attribs: {
        a_before: place(0), a_from: place(1), a_to: place(2), a_after: place(3), a_levels: column(0, 1, 4, 1),
        a_groundBefore: ground(0), a_groundFrom: ground(1), a_groundTo: ground(2), a_groundAfter: ground(3), a_receivedFrom: received(1), a_receivedTo: received(2),
      },
    });
    // Nothing can be written to a buffer that is still bound for reading.
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    shape.data = undefined;
    shape.read = undefined;
  }

  private free(gl: WebGL2RenderingContext, { buffers, points, segments }: Shape) {
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    for (const vertices of [points, segments]) if (vertices?.vertexArrayObject) gl.deleteVertexArray(vertices.vertexArrayObject);
  }

  private forget(gl: WebGL2RenderingContext) {
    for (const shape of this.old.splice(0)) this.free(gl, shape);
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= KEPT) return;
      if (this.wanted.has(key)) continue;
      this.free(gl, tile.shape);
      this.tiles.delete(key);
    }
  }
}
