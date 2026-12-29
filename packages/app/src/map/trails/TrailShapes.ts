import { createProgram, type Ground, type Place } from "@rando/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { POINT_SIZE } from "../../data/lines.ts";
import { fragmentShader, nothingShader, POINT_VALUES, pointShader, vertexShader } from "./trailShaders.ts";

const FLOATS = 4;

export interface Shape {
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

/** A shape in its place. */
export interface Drawn extends Place {
  shape: Shape;
  /** Part of the shape to show, from its west and north to its east and south. */
  clip: [number, number, number, number];
  /** How far it starts, the centre of the view being at 1. */
  away: number;
}
export const WHOLE: Drawn["clip"] = [-Infinity, -Infinity, Infinity, Infinity];

/** The trails on the graphics card, with the ground at each of their points. */
export class TrailShapes {
  /** Draws the segments of a shape. */
  readonly program: twgl.ProgramInfo;
  private pointProgram: twgl.ProgramInfo;
  private map: MapLibre;
  private gl: WebGL2RenderingContext;
  private ground: Ground;
  private pictures = 0;

  constructor(map: MapLibre, gl: WebGL2RenderingContext, ground: Ground) {
    this.map = map;
    this.gl = gl;
    this.ground = ground;
    this.program = createProgram(gl, [vertexShader, fragmentShader]);
    this.pointProgram = createProgram(gl, [pointShader, nothingShader], Object.keys(POINT_VALUES));
  }

  /** Reads the ground at the points of new tiles, then of those that were read the longest ago among those where it has changed since. */
  readGround(places: Drawn[]) {
    const { gl } = this;
    const { version } = this.ground;
    this.pictures++;
    const stale = places.map((place) => {
      this.upload(place.shape);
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

  private upload(shape: Shape) {
    if (!shape.data) return;
    const { gl } = this;
    this.free(shape);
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
    const place = (point: number) => column(0, point, 0, 3);
    const ground = (point: number) => column(1, point, 0, POINT_VALUES.p_ground);
    const received = (point: number) => column(1, point, POINT_VALUES.p_ground, POINT_VALUES.p_received);
    shape.buffers = buffers;
    shape.count = Math.max(0, points - 3);
    shape.points = twgl.createVertexArrayInfo(context, this.pointProgram, { numElements: points, attribs: { a_point: column(0, 0, 0, 3, 0) } });
    shape.segments = twgl.createVertexArrayInfo(context, this.program, {
      numElements: 4,
      attribs: {
        a_before: place(0), a_from: place(1), a_to: place(2), a_after: place(3), a_levels: column(0, 1, 3, 1),
        a_groundBefore: ground(0), a_groundFrom: ground(1), a_groundTo: ground(2), a_groundAfter: ground(3), a_receivedFrom: received(1), a_receivedTo: received(2),
      },
    });
    // Nothing can be written to a buffer that is still bound for reading.
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    shape.data = undefined;
    shape.read = undefined;
  }

  free({ buffers, points, segments }: Shape) {
    const { gl } = this;
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    for (const vertices of [points, segments]) if (vertices?.vertexArrayObject) gl.deleteVertexArray(vertices.vertexArrayObject);
  }
}
