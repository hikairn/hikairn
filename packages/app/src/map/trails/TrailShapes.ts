import { partOf, type Place } from "@hikairn/engine";
import { createProgram, type Ground } from "@hikairn/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { POINT_SIZE } from "../../data/lines.ts";
import {
  fragmentShader,
  nothingShader,
  POINT_VALUES,
  pointShader,
  vertexShader,
} from "./trailShaders.ts";

/** Bytes of a number. */
const FLOAT = Float32Array.BYTES_PER_ELEMENT;

/** Some lines, and what the graphics card has of them for the mode in which they were last drawn. */
export interface Shape {
  data: Float32Array;
  owner?: TrailShapes;
  /** The points, then the ground at each of them. */
  buffers: WebGLBuffer[];
  points?: twgl.VertexArrayInfo;
  segments?: twgl.VertexArrayInfo;
  /** Its sides in tiles, from the corner of its own: west, north, east and south. */
  bounds?: [number, number, number, number];
  /** Number of segments. */
  count: number;
  /**
   * Which ground was read for them, in which picture, and up to which version of the ground it is
   * still the same.
   */
  read?: { ground: string; at: number; version: number };
}

export const shapeOf = (data: Float32Array): Shape => ({ data, buffers: [], count: 0 });

export function freeShape(gl: WebGL2RenderingContext, { buffers, points, segments }: Shape) {
  for (const buffer of buffers) gl.deleteBuffer(buffer);
  for (const vertices of [points, segments])
    if (vertices?.vertexArrayObject) gl.deleteVertexArray(vertices.vertexArrayObject);
}

/** A shape in its place. */
export interface Drawn extends Place {
  shape: Shape;
  /** Part of the shape to show, from its west and north to its east and south. */
  clip: [number, number, number, number];
  /** How far it starts, the center of the view being at 1. */
  away: number;
}
export const WHOLE: Drawn["clip"] = [-Infinity, -Infinity, Infinity, Infinity];

/** The first and the last points are spare. */
function boundsOf(data: Float32Array): Shape["bounds"] {
  const bounds: Shape["bounds"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = POINT_SIZE; i < data.length - POINT_SIZE; i += POINT_SIZE) {
    bounds[0] = Math.min(bounds[0], data[i]);
    bounds[1] = Math.min(bounds[1], data[i + 1]);
    bounds[2] = Math.max(bounds[2], data[i]);
    bounds[3] = Math.max(bounds[3], data[i + 1]);
  }
  return bounds;
}

/** The tiles of the ground that a shape lies on. */
function drawnUnder(tiles: (Place & { key: string })[], drawn: Drawn) {
  const { bounds } = drawn.shape;
  if (!bounds) return [];
  const [west, north, east, south] = bounds;
  return tiles.filter((tile) => {
    const [left, top, size] = partOf(tile, drawn);
    return left <= east && left + size >= west && top <= south && top + size >= north;
  });
}

/**
 * The trails on the graphics card, with the ground at each of their points, or without it on the
 * flat map.
 */
export class TrailShapes {
  /** Draws the segments of a shape. */
  readonly program: twgl.ProgramInfo;
  private pointProgram?: twgl.ProgramInfo;
  private map: MapLibre;
  private gl: WebGL2RenderingContext;
  private ground: Ground | null;
  private pictures = 0;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, ground: Ground | null) {
    this.map = map;
    this.gl = gl;
    this.ground = ground;
    this.program = createProgram(gl, [vertexShader(!ground), fragmentShader(!ground)]);
    if (ground)
      this.pointProgram = createProgram(
        gl,
        [pointShader, nothingShader],
        Object.keys(POINT_VALUES),
      );
  }

  /** Prepares what is about to be drawn. */
  prepare(places: Drawn[]) {
    for (const { shape } of places) this.upload(shape);
    if (this.ground) this.readGround(this.ground, places);
  }

  /**
   * Reads the ground at the points of new tiles, then of those that were read the longest ago among
   * those where it has changed since.
   */
  private readGround(ground: Ground, places: Drawn[]) {
    const { gl } = this;
    const program = this.pointProgram!;
    const { version, surface } = ground;
    const { tiles } = surface;
    this.pictures++;
    const stale = places
      .filter(({ shape }) => shape.points && shape.read?.version !== version)
      .map((place) => ({
        ...place,
        now: drawnUnder(tiles, place)
          .map((tile) => `${tile.key}:${ground.on(tile).state}`)
          .join(),
      }))
      .filter(({ shape: { read }, now }) => {
        if (read?.ground !== now) return true;
        read.version = version;
      })
      .sort((a, b) => (a.shape.read?.at ?? 0) - (b.shape.read?.at ?? 0));
    const fresh = stale.filter(({ shape }) => !shape.read).length;
    const due = stale.slice(0, fresh + ground.take(stale.length - fresh));
    if (due.length < stale.length) this.map.triggerRepaint();
    if (!due.length) return;
    gl.useProgram(program.program);
    gl.enable(gl.RASTERIZER_DISCARD);
    for (const { zoom, x, y, shape, now } of due) {
      const size = 1 / 2 ** zoom;
      // Relative to the tile itself, so that it holds wherever the camera goes.
      twgl.setUniforms(program, {
        ...ground.uniformsAt([x * size, y * size]),
        ...surface.uniforms,
        u_tile: [0, 0, size],
        u_place: [x, y, zoom],
      });
      twgl.setBuffersAndAttributes(gl as unknown as WebGLRenderingContext, program, shape.points!);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, shape.buffers[1]);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, shape.points!.numElements);
      gl.endTransformFeedback();
      shape.read = { ground: now, at: this.pictures, version };
    }
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.disable(gl.RASTERIZER_DISCARD);
  }

  private upload(shape: Shape) {
    if (shape.owner === this) return;
    const { gl } = this;
    freeShape(gl, shape);
    shape.owner = this;
    shape.read = undefined;
    const context = gl as unknown as WebGLRenderingContext;
    const points = shape.data.length / POINT_SIZE;
    const values = POINT_VALUES.p_ground + POINT_VALUES.p_received;
    const buffers = [twgl.createBufferFromTypedArray(context, shape.data)];
    if (this.pointProgram) {
      buffers.push(gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]);
      gl.bufferData(gl.ARRAY_BUFFER, points * values * FLOAT, gl.STATIC_COPY);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    // One instance for each segment, which reads the points around it.
    const column = (from: 0 | 1, point: number, first: number, numComponents = 4, divisor = 1) => {
      const stride = [POINT_SIZE, values][from] * FLOAT;
      return {
        buffer: buffers[from],
        numComponents,
        type: gl.FLOAT,
        stride,
        offset: point * stride + first * FLOAT,
        divisor,
      };
    };
    const place = (point: number) => column(0, point, 0, 3);
    const ground = (point: number) => column(1, point, 0, POINT_VALUES.p_ground);
    const received = (point: number) =>
      column(1, point, POINT_VALUES.p_ground, POINT_VALUES.p_received);
    shape.buffers = buffers;
    shape.bounds = boundsOf(shape.data);
    shape.count = Math.max(0, points - 3);
    if (this.pointProgram)
      shape.points = twgl.createVertexArrayInfo(context, this.pointProgram, {
        numElements: points,
        attribs: { a_point: column(0, 0, 0, 3, 0) },
      });
    shape.segments = twgl.createVertexArrayInfo(context, this.program, {
      numElements: 4,
      attribs: {
        a_before: place(0),
        a_from: place(1),
        a_to: place(2),
        a_after: place(3),
        a_levels: column(0, 1, 3, 1),
        ...(this.pointProgram && {
          a_groundBefore: ground(0),
          a_groundFrom: ground(1),
          a_groundTo: ground(2),
          a_groundAfter: ground(3),
          a_receivedFrom: received(1),
          a_receivedTo: received(2),
        }),
      },
    });
    // Nothing can be written to a buffer that is still bound for reading.
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
}
