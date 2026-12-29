import { distancesOf, type LonLat, type Track, toTile } from "@hikairn/engine";
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { type ColourMode, levelAt, ramp, unknownColour } from "../../colours.ts";
import { layOut, type Levels, type Line, waysOf } from "../../data/lines.ts";
import type { Hike } from "../../data/hikes.ts";
import { TRAIL_TILES_ZOOM } from "../../data/sources.ts";
import { TRAIL_ZOOM } from "../../store.ts";
import { createSquareProgram, drawSquare, flatViewOf, type Ground, reachOf, sightOf, toRgb, viewOf } from "@hikairn/engine/scene";
import { EDGES_GONE, GONE } from "../distance.ts";
import { type Drawn, type Shape, TrailShapes, WHOLE } from "./TrailShapes.ts";
import { glowShader } from "./trailShaders.ts";
import { type DrawnTrails, FIRST_ZOOM, TrailTiles } from "./TrailTiles.ts";

const UNRATED: Levels = { grade: -1, exposure: -1, slope: -1 };
/** Hikes stand out by a glow of ink under the ways that they follow. */
const BAND: Levels = { ...UNRATED, band: true };
/** Strength of the glow of the hikes, then of those under the pointer. */
const GLOW = 0.45;
const POINTED_GLOW = 0.85;
/** Colour of what was walked. */
const WALKED = "#1476ff";
const COLOURS = [unknownColour, ...ramp].flatMap(toRgb);

/** Where the levels of each mode are in the packed number. */
const SHIFTS: Record<ColourMode, number> = { grade: 0, exposure: 3, slope: 6 };

/** Lines that belong to no tile, with their shape for the zoom where they were last seen. */
interface Own {
  lines: Line[];
  drawn?: Drawn;
}

function placeOf(lines: Line[], zoom: number): Drawn {
  const [[lon, lat]] = lines[0].points;
  const [x, y] = toTile([lon, lat], zoom).map(Math.floor);
  return { zoom, x, y, clip: WHOLE, away: 0, shape: { data: layOut(lines, zoom, x, y), buffers: [], count: 0 } };
}

const bandOf = (hikes: Hike[]) => waysOf(hikes).map((points): Line => ({ points, levels: () => BAND }));

/**
 * Trails drawn over the relief. MapLibre paints lines on the ground, which stretches them on cliffs and close to the camera.
 * These keep the same width everywhere. The flat map has its own, without any height.
 */
export class TrailLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private ground: Ground;
  private flat: boolean;
  private shapes!: TrailShapes;
  private glow!: twgl.ProgramInfo;
  private tiles?: TrailTiles;
  private drawn: DrawnTrails[] = [];
  private look: { colour: ColourMode; ink: string } = { colour: "grade", ink: "#000000" };
  private track: Own = { lines: [] };
  private walked: Own = { lines: [] };
  /** The band under the hikes of each tile. */
  private hikes = new Map<Hike[], Own>();
  private pointed: Own = { lines: [] };
  /** Shapes that are no longer shown. */
  private old: Shape[] = [];

  constructor(ground: Ground, flat: boolean) {
    this.ground = ground;
    this.flat = flat;
    this.id = flat ? "flat-trails" : "trails";
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    // A new style takes the layer away and puts it back, so what it made lasts as long as the map.
    if (this.gl === gl) return;
    this.gl = gl;
    this.shapes = new TrailShapes(map, gl, this.flat ? null : this.ground);
    this.glow = createSquareProgram(gl, glowShader);
    this.tiles = new TrailTiles(map, this.shapes);
    this.ground.wait();
  }

  setLook(colour: ColourMode, ink: string) {
    this.look = { colour, ink };
    this.map?.triggerRepaint();
  }

  /** Shows a route above the other trails, or its bare lines until it is rated. */
  setTrack(track: Track | undefined, lines: LonLat[][]) {
    const distances = track && distancesOf(track);
    this.replace("track", track ? [{ points: track.points, levels: (i) => ({
      grade: levelAt(track, i, "grade", distances!), exposure: levelAt(track, i, "exposure", distances!), slope: levelAt(track, i, "slope", distances!),
    }) }] : lines.map((points) => ({ points, levels: () => UNRATED })));
  }

  /** Shows what was walked, between pauses. */
  setWalked(parts: LonLat[][]) {
    this.replace("walked", parts.filter(({ length }) => length > 1).map((points): Line => ({ points, levels: () => BAND })));
  }

  /** Outlines the ways that belong to hikes. */
  setHikes(tiles: Hike[][]) {
    const before = this.hikes;
    this.hikes = new Map(tiles.map((hikes) => [hikes, before.get(hikes) ?? { lines: bandOf(hikes) }]));
    for (const [hikes, { drawn }] of before) if (drawn && !this.hikes.has(hikes)) this.old.push(drawn.shape);
    this.map?.triggerRepaint();
  }

  /** The same, more strongly, for those under the pointer. */
  setPointed(hikes: Hike[]) {
    this.replace("pointed", bandOf(hikes));
  }

  private replace(part: "track" | "pointed" | "walked", lines: Line[]) {
    const { drawn } = this[part];
    if (drawn) this.old.push(drawn.shape);
    this[part] = { lines };
    this.map?.triggerRepaint();
  }

  /** Lays lines out for the zoom, like the tiles of trails. From afar, all their points would be smaller than a pixel. It waits for the zoom to settle. */
  private seen(own: Own): Drawn[] {
    if (!own.lines.length) return [];
    const zoom = Math.min(TRAIL_TILES_ZOOM, Math.max(FIRST_ZOOM, Math.floor(this.map.getZoom())));
    if (own.drawn && own.drawn.zoom !== zoom && this.map.isZooming()) this.map.triggerRepaint();
    else if (own.drawn?.zoom !== zoom) {
      if (own.drawn) this.old.push(own.drawn.shape);
      own.drawn = placeOf(own.lines, zoom);
    }
    return [own.drawn];
  }

  /** The point of the trails in view that is the closest to the pointer, within some metres of a place and some pixels. */
  nearest(place: LonLat, within: number, pointer: { x: number; y: number }, radius: number) {
    return this.tiles?.nearest(this.drawn, place, within, pointer, radius) ?? null;
  }

  /** On the flat map, everything is as far as the centre. */
  private lookFlat(input: CustomRenderMethodInput) {
    const { origin, uniforms } = flatViewOf(this.map, input);
    return { origin, places: this.tiles!.places(this.ground.surface.tiles, () => 1), uniforms };
  }

  private lookOnRelief(input: CustomRenderMethodInput) {
    const { ground } = this;
    const view = viewOf(this.map, input);
    const { origin, uniforms } = view;
    const sight = sightOf(view, ground.range);
    const places = this.tiles!.places(ground.surface.tiles, (zoom, x, y) => {
      const size = 1 / 2 ** zoom;
      const away = sight([x * size, y * size], size);
      return away === null ? null : away / uniforms.u_metres / uniforms.u_reach;
    });
    return { origin, places, uniforms: { ...ground.uniforms(origin), ...uniforms, ...ground.sky } };
  }

  /** The parts of a way overlap, and would shine twice there. So the opacity of the screen, which nothing uses, first keeps the strongest of them. */
  private startGlow(gl: WebGL2RenderingContext) {
    gl.colorMask(false, false, false, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendEquation(gl.MAX);
  }

  /** Lays them all at once, and makes the screen opaque again. */
  private endGlow(gl: WebGL2RenderingContext) {
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ZERO);
    drawSquare(gl, this.glow, { u_ink: toRgb(this.look.ink) }, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    this.drawn = [];
    const { flat } = this;
    const own = [...this.seen(this.track), ...this.seen(this.walked)];
    if ((zoom < TRAIL_ZOOM && !own.length) || !this.ground.ready) return;
    const { program } = this.shapes;
    const { fov, nearZ, farZ } = input;
    const { origin, places, uniforms } = flat ? this.lookFlat(input) : this.lookOnRelief(input);
    const pixelRatio = this.map.getPixelRatio();
    const context = gl as unknown as WebGLRenderingContext;

    const glows = (hikes: Own[]) => (zoom > TRAIL_ZOOM ? hikes.flatMap((own) => this.seen(own)) : []);
    const [hikes, pointed] = [glows([...this.hikes.values()]), glows([this.pointed])];
    this.shapes.prepare([...places, ...hikes, ...pointed, ...own]);
    gl.useProgram(program.program);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    if (flat) gl.disable(gl.DEPTH_TEST);
    twgl.setUniforms(program, {
      ...uniforms, u_eyeReach: reachOf(this.map, fov),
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
    if (hikes.length || pointed.length) {
      twgl.setUniforms(program, { u_glow: true, u_opacity: GLOW });
      this.startGlow(gl);
      drawAll(hikes, 0, grow(5, 13));
      twgl.setUniforms(program, { u_opacity: POINTED_GLOW });
      drawAll(pointed, 0, grow(6, 15));
      this.endGlow(gl);
      gl.useProgram(program.program);
      gl.depthMask(false);
      if (!flat) gl.enable(gl.DEPTH_TEST);
    }
    twgl.setUniforms(program, { u_glow: false, u_opacity: 1 });
    if (zoom >= TRAIL_ZOOM) this.drawn = places;
    drawAll(places, grow(1.6, 5.5), grow(0.8, 3));
    twgl.setUniforms(program, { u_shown: 1, u_ink: toRgb(WALKED) });
    drawAll(own, 9, 5.5);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    if (flat) gl.enable(gl.DEPTH_TEST);
    for (const shape of this.old.splice(0)) this.shapes.free(shape);
  }
}
