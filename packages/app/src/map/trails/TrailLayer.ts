import { distancesOf, type LonLat, type Track, toTile } from "@rando/engine";
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { type ColourMode, levelAt, ramp, unknownColour } from "../../colours.ts";
import { layOut, type Levels, type Line } from "../../data/lines.ts";
import type { Hike } from "../../data/hikes.ts";
import { TRAIL_TILES_ZOOM } from "../../data/sources.ts";
import { TRAIL_ZOOM } from "../../store.ts";
import { type Ground, reachOf, sightOf, toRgb, viewOf } from "@rando/engine/scene";
import { EDGES_GONE, GONE } from "../distance.ts";
import { type Drawn, type Shape, TrailShapes, WHOLE } from "./TrailShapes.ts";
import { type DrawnTrails, FIRST_ZOOM, TrailTiles } from "./TrailTiles.ts";

/** Hikes are a band of ink under the trails that they follow. */
const BAND: Levels = { grade: -1, exposure: -1, slope: -1, band: true };
const COLOURS = [unknownColour, ...ramp].flatMap(toRgb);

/** Where the levels of each mode are in the packed number. */
const SHIFTS: Record<ColourMode, number> = { grade: 0, exposure: 3, slope: 6 };

/** Lines that belong to no tile. */
function placeOf(lines: Line[]): Drawn | null {
  if (!lines.length) return null;
  const [[lon, lat]] = lines[0].points;
  const [x, y] = toTile([lon, lat], TRAIL_TILES_ZOOM).map(Math.floor);
  return { zoom: TRAIL_TILES_ZOOM, x, y, clip: WHOLE, away: 0, shape: { data: layOut(lines, TRAIL_TILES_ZOOM, x, y), buffers: [], count: 0 } };
}

/** The ways of some hikes. Many hikes share the same ones, which are drawn once. */
function bandOf(hikes: Hike[]): Line[] {
  const seen = new Set<string>();
  const parts: LonLat[][] = [];
  for (const { points } of hikes.flatMap(({ lines }) => lines)) {
    let part: LonLat[] = [];
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const key = from < to ? `${from}/${to}` : `${to}/${from}`;
      if (seen.has(key)) {
        part = [];
        continue;
      }
      seen.add(key);
      if (!part.length) parts.push(part = [from]);
      part.push(to);
    }
  }
  return parts.map((points) => ({ points, levels: () => BAND }));
}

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
  private ground: Ground;
  private shapes!: TrailShapes;
  private tiles?: TrailTiles;
  private drawn: DrawnTrails[] = [];
  private look: { colour: ColourMode; ink: string } = { colour: "grade", ink: "#000000" };
  private track: Drawn | null = null;
  /** The band under the hikes of each tile. */
  private hikes = new Map<Hike[], Drawn | null>();
  private pointed: Drawn | null = null;
  /** Shapes that are no longer shown. */
  private old: Shape[] = [];

  constructor(ground: Ground) {
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    // A new style takes the layer away and puts it back, so what it made lasts as long as the map.
    if (this.gl === gl) return;
    this.gl = gl;
    this.shapes = new TrailShapes(map, gl, this.ground);
    this.tiles = new TrailTiles(map, this.ground, this.shapes);
  }

  setLook(colour: ColourMode, ink: string) {
    this.look = { colour, ink };
    this.map?.triggerRepaint();
  }

  /** Shows a route above the other trails. */
  setTrack(track?: Track) {
    const distances = track && distancesOf(track);
    this.replace("track", track ? [{ points: track.points, levels: (i) => ({
      grade: levelAt(track, i, "grade", distances!), exposure: levelAt(track, i, "exposure", distances!), slope: levelAt(track, i, "slope", distances!),
    }) }] : []);
  }

  /** Shows which trails belong to a hike. */
  setHikes(tiles: Hike[][]) {
    const before = this.hikes;
    this.hikes = new Map(tiles.map((hikes) => [hikes, before.get(hikes) ?? placeOf(bandOf(hikes))]));
    for (const [hikes, place] of before) if (place && !this.hikes.has(hikes)) this.old.push(place.shape);
    this.map?.triggerRepaint();
  }

  /** The same, more strongly, for those under the pointer. */
  setPointed(hikes: Hike[]) {
    this.replace("pointed", bandOf(hikes));
  }

  private replace(part: "track" | "pointed", lines: Line[]) {
    const before = this[part];
    if (before) this.old.push(before.shape);
    this[part] = placeOf(lines);
    this.map?.triggerRepaint();
  }

  /** The point of the trails in view that is the closest to the pointer, within some metres of a place and some pixels. */
  nearest(place: LonLat, within: number, pointer: { x: number; y: number }, radius: number) {
    return this.tiles?.nearest(this.drawn, place, within, pointer, radius) ?? null;
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    this.drawn = [];
    if ((zoom < TRAIL_ZOOM && !this.track) || !this.ground.ready) return;
    const { program } = this.shapes;
    const { fov, nearZ, farZ } = input;
    const view = viewOf(this.map, input);
    const { origin, uniforms } = view;
    const sight = sightOf(view, this.ground.range);
    const reach = reachOf(this.map, fov);
    const places = this.tiles!.places((zoom, x, y) => {
      const size = 1 / 2 ** zoom;
      const away = sight([x * size, y * size], size);
      return away === null ? null : away / uniforms.u_metres / uniforms.u_reach;
    });
    const pixelRatio = this.map.getPixelRatio();
    const context = gl as unknown as WebGLRenderingContext;
    const seen = { ...this.ground.uniforms(origin), ...uniforms, ...this.ground.sky, u_eyeReach: reach };

    const hikes = [...this.hikes.values()].filter((place) => place !== null);
    this.shapes.readGround([...places, ...hikes, ...[this.pointed, this.track].filter((place) => place !== null)]);
    gl.useProgram(program.program);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    twgl.setUniforms(program, {
      ...seen,
      u_viewport: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      u_depth: (-2 * farZ * nearZ) / (farZ - nearZ),
      u_ramp: COLOURS, u_ink: toRgb(this.look.ink), u_shift: SHIFTS[this.look.colour],
      // They come in little by little from the zoom where they are loaded.
      u_shown: Math.min(1, Math.max(0, zoom - TRAIL_ZOOM)),
    });

    const draw = ({ zoom, x, y, shape, clip }: Drawn) => {
      if (!shape.segments) return;
      const size = 1 / 2 ** zoom;
      twgl.setUniforms(program, { u_clip: clip, u_tile: [x * size - origin[0], y * size - origin[1], size] });
      twgl.setBuffersAndAttributes(context, program, shape.segments);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
    };
    const drawAll = (shown: Drawn[], edge: number, line: number) => {
      for (const [width, isEdge] of [[edge, true], [line, false]] as const) {
        if (!width) continue;
        twgl.setUniforms(program, { u_width: width * pixelRatio, u_edge: isEdge });
        for (const place of shown) if (place.away < (isEdge ? EDGES_GONE : GONE)) draw(place);
      }
    };
    const grow = (far: number, near: number) => far + (near - far) * Math.min(1, Math.max(0, zoom - FIRST_ZOOM) / 5);
    drawAll(hikes, 0, grow(2.2, 7.5));
    if (this.pointed) drawAll([this.pointed], 0, grow(6, 14));
    if (zoom >= TRAIL_ZOOM) this.drawn = places;
    drawAll(places, grow(1.6, 5.5), grow(0.8, 3));
    if (this.track) {
      twgl.setUniforms(program, { u_shown: 1 });
      drawAll([this.track], 9, 5.5);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
    for (const shape of this.old.splice(0)) this.shapes.free(shape);
  }
}
