import { distancesOf, fromTile, type LonLat, modulo, type Track, toTile, worldMetres } from "@rando/engine";
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { type ColourMode, levelAt, ramp, unknownColour } from "../colours.ts";
import { hasExposure, layOut, type Levels, type Line, POINT_SIZE } from "../data/lines.ts";
import { rating } from "../data/rating.ts";
import type { Hike } from "../data/hikes.ts";
import { TRAIL_TILES_ZOOM } from "../data/sources.ts";
import { RATING_ZOOM, TRAIL_ZOOM } from "../store.ts";
import { createProgram, type Ground, type Place, reachOf, sightOf, Tiles, toRgb, viewOf, worldSize } from "@rando/engine/scene";
import { EDGES_GONE, GONE, workedOutUpTo } from "./distance.ts";
import { fragmentShader, nothingShader, POINT_VALUES, pointShader, vertexShader } from "./trailShaders.ts";

/** Zoom of the first tiles, which are also used from further away. */
const FIRST_ZOOM = 10;
/** Tiles loaded at the same time. */
const ASKED = 8;
const FLOATS = 4;
/** Hikes are a band of ink under the trails that they follow. */
const BAND: Levels = { grade: -1, exposure: -1, slope: -1, band: true };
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
/** The trails of a tile. */
interface Trails {
  shape: Shape;
  /** Its points, to find the one that is pointed at. */
  points: Float32Array;
  exposed: boolean;
}
interface Drawn extends Place {
  shape: Shape;
  /** Part of the shape to show, from its west and north to its east and south. */
  clip: [number, number, number, number];
  /** How far it starts, the centre of the view being at 1. */
  away: number;
}
/** How far a tile starts, or nothing where it is out of view. */
type Distance = (zoom: number, x: number, y: number) => number | null;

const WHOLE: Drawn["clip"] = [-Infinity, -Infinity, Infinity, Infinity];
/** Lines that belong to no tile. */
function placeOf(lines: Line[]): Drawn | null {
  if (!lines.length) return null;
  const [[lon, lat]] = lines[0].points;
  const [x, y] = toTile([lon, lat], TRAIL_TILES_ZOOM).map(Math.floor);
  return { zoom: TRAIL_TILES_ZOOM, x, y, clip: WHOLE, away: 0, shape: { data: layOut(lines, TRAIL_TILES_ZOOM, x, y), buffers: [], count: 0 } };
}

const bandOf = (hikes: Hike[]) => hikes.flatMap(({ lines }) => lines.map(({ points }): Line => ({ points, levels: () => BAND })));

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
  /** The trails as they are mapped, and those that already have their ratings. */
  private mapped = this.trails(false);
  private rated = this.trails(true);
  private drawn: Drawn[] = [];
  private look: { colour: ColourMode; ink: string } = { colour: "grade", ink: "#000000" };
  private track: Drawn | null = null;
  private hikes: Drawn | null = null;
  private pointed: Drawn | null = null;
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
    this.mapped = this.trails(false);
    this.rated = this.trails(true);
  }

  private trails(rated: boolean) {
    return new Tiles<Trails>({
      atOnce: ASKED,
      load: async ({ zoom, x, y }) => {
        const points = await rating.trailLines(zoom, x, y, rated);
        const exposed = points.some((value, i) => i % POINT_SIZE === POINT_SIZE - 1 && hasExposure(value));
        return { points, exposed, shape: { data: points, buffers: [], count: 0 } };
      },
      free: ({ shape }) => this.free(this.gl!, shape),
      ready: () => this.map.triggerRepaint(),
    });
  }

  /** What is known of the trails of a tile. */
  private trailsAt(place: Place) {
    return this.rated.get(place) ?? this.mapped.get(place);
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

  /** Restrict the search on the ground, then measure the distance on the screen. */
  nearest(place: LonLat, within: number, pointer: { x: number; y: number }, radius: number): LonLat | null {
    const reach = within / worldMetres(place[1]);
    let found: LonLat | null = null;
    for (const { zoom, x, y, clip } of this.drawn) {
      const points = this.trailsAt({ zoom, x, y })?.points;
      if (!points) continue;
      const [px, py] = toTile(place, zoom);
      const left = px - x, top = py - y, margin = reach * 2 ** zoom;
      if (Math.max(-left, left - 1, -top, top - 1) > margin) continue;
      for (let from = 0; from + POINT_SIZE < points.length; from += POINT_SIZE) {
        const to = from + POINT_SIZE;
        if (points[from + 3] < 0 || points[from + 3] !== points[to + 3]) continue;
        const ax = points[from], ay = points[from + 1], bx = points[to], by = points[to + 1];
        if (left < Math.min(ax, bx) - margin || left > Math.max(ax, bx) + margin ||
            top < Math.min(ay, by) - margin || top > Math.max(ay, by) + margin) continue;
        const a = this.map.project(fromTile([x + ax, y + ay], zoom));
        const b = this.map.project(fromTile([x + bx, y + by], zoom));
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((pointer.x - a.x) * dx + (pointer.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const distance = Math.hypot(a.x + t * dx - pointer.x, a.y + t * dy - pointer.y);
        if (distance >= radius) continue;
        const u = ax + t * (bx - ax), v = ay + t * (by - ay);
        if (u < clip[0] || v < clip[1] || u > clip[2] || v > clip[3]) continue;
        found = fromTile([x + u, y + v], zoom);
        radius = distance;
      }
    }
    return found;
  }

  /** Whether the relief is fine enough to judge the drop beside any visible trail. */
  exposureKnown() {
    const rated = this.rated.inView.filter(({ shape }) => shape.count);
    return !rated.length || rated.some(({ exposed }) => exposed);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    this.drawn = [];
    if ((zoom < TRAIL_ZOOM && !this.track) || !this.ground.ready) return;
    const { fov, nearZ, farZ } = input;
    const view = viewOf(this.map, input);
    const { origin, uniforms } = view;
    const sight = sightOf(view, this.ground.range);
    const reach = reachOf(this.map, fov);
    const places = this.places((zoom, x, y) => {
      const size = 1 / 2 ** zoom;
      const away = sight([x * size, y * size], size);
      return away === null ? null : away / uniforms.u_metres / uniforms.u_reach;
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

    const draw = ({ zoom, x, y, shape, clip }: Drawn) => {
      if (!shape.segments) return;
      const size = 1 / 2 ** zoom;
      twgl.setUniforms(this.program, { u_clip: clip, u_tile: [x * size - origin[0], y * size - origin[1], size] });
      twgl.setBuffersAndAttributes(context, this.program, shape.segments);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
    };
    const drawAll = (shown: Drawn[], edge: number, line: number) => {
      for (const [width, isEdge] of [[edge, true], [line, false]] as const) {
        if (!width) continue;
        twgl.setUniforms(this.program, { u_width: width * pixelRatio, u_edge: isEdge });
        for (const place of shown) if (place.away < (isEdge ? EDGES_GONE : GONE)) draw(place);
      }
    };
    const grow = (far: number, near: number) => far + (near - far) * Math.min(1, Math.max(0, zoom - FIRST_ZOOM) / 5);
    if (this.hikes) drawAll([this.hikes], 0, grow(2.2, 7.5));
    if (this.pointed) drawAll([this.pointed], 0, grow(6, 14));
    if (zoom >= TRAIL_ZOOM) this.drawn = places;
    drawAll(places, grow(1.6, 5.5), grow(0.8, 3));
    if (this.track) {
      twgl.setUniforms(this.program, { u_shown: 1 });
      drawAll([this.track], 9, 5.5);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
    for (const shape of this.old.splice(0)) this.free(gl, shape);
  }

  /** Reads the ground at the points of new tiles, then of those that were read the longest ago among those where it has changed since. */
  private readGround(gl: WebGL2RenderingContext, places: Drawn[]) {
    this.pictures++;
    const { version } = this.ground;
    const stale = places.map((place) => {
      this.upload(gl, place.shape);
      const level = this.ground.levelAt(place.away);
      return { ...place, level, ground: `${version}/${level}` };
    }).filter(({ shape, ground }) => shape.points && shape.read?.ground !== ground)
      .sort((a, b) => (a.shape.read?.at ?? 0) - (b.shape.read?.at ?? 0));
    const fresh = stale.filter(({ shape }) => !shape.read).length;
    const due = stale.slice(0, fresh + this.ground.take(stale.length - fresh));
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
  private places(distance: Distance): Drawn[] {
    const rated = workedOutUpTo(this.map.getZoom());
    type Square = Place & { away: number };
    /** Tiles too coarse to be rated are split where ratings show. */
    const split = (zoom: number, x: number, y: number): Square[] => {
      const away = distance(zoom, x, y);
      if (away === null || away >= GONE) return [];
      if (zoom >= FIRST_ZOOM && (zoom >= RATING_ZOOM || away >= rated)) return [{ zoom, x, y, away }];
      return [0, 1, 2, 3].flatMap((i) => split(zoom + 1, 2 * x + (i % 2), 2 * y + (i >> 1)));
    };
    const squares = new Map(this.ground.surface.tiles().filter(({ zoom }) => zoom >= FIRST_ZOOM - 1).map(({ zoom, x, y }) => {
      const up = Math.max(zoom - TRAIL_TILES_ZOOM, 0);
      const square = [zoom - up, x >> up, y >> up] as const;
      return [square.join(), square];
    }));
    const tiles = [...squares.values()].flatMap((square) => split(...square));
    this.rated.want(tiles.filter(({ zoom, away }) => zoom >= RATING_ZOOM && away < rated));
    this.mapped.want(tiles.filter((tile) => !this.rated.get(tile)));
    return tiles.flatMap(({ zoom, x, y, away }): Drawn[] => {
      const place = (zoom: number, x: number, y: number, clip = WHOLE): Drawn[] => {
        const trails = this.trailsAt({ zoom, x, y });
        return trails ? [{ zoom, x, y, shape: trails.shape, clip, away }] : [];
      };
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
}
