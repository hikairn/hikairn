import { clamp, cornerFrom, type LonLat, mix, type Track, toTile } from "@hikairn/engine";
import type { CustomRenderMethodInput } from "maplibre-gl";
import * as twgl from "twgl.js";
import { type ColorMode, COLORS, nameOfStep, OWN_COLOR, PAPER } from "../../colors.ts";
import {
  type Kept,
  keptLines,
  LEVEL_BITS,
  layOut,
  type Levels,
  type Line,
  linesOf,
  ratedLine,
  SHIFTS,
  UNRATED,
} from "../../data/lines.ts";
import type { Hike } from "../../data/hikes.ts";
import { OWN_ZOOM, TRAIL_TILES_ZOOM } from "../../zooms.ts";
import {
  createSquareProgram,
  drawSquare,
  flatViewOf,
  GroundLayer,
  reachOf,
  sightOf,
  toRgb,
} from "@hikairn/engine/scene";
import { shownAt } from "../fading.ts";
import { type Drawn, freeShape, type Shape, shapeOf, TrailShapes, WHOLE } from "./TrailShapes.ts";
import { glowShader } from "./trailShaders.ts";
import { TrailTiles } from "./TrailTiles.ts";
import { GROWING, WAY_WIDTHS } from "../style/lines.ts";

/**
 * Hikes stand out by a white glow under the ways that they follow. A dark one would look like a
 * shadow.
 */
const BAND: Levels = { ...UNRATED, band: true };
/** Strength of the glow of the hikes, then of those under the pointer. */
const GLOW = 0.8;
const POINTED_GLOW = 1;
/** Widths where lines start to get wider and where they stop, in points. */
const WIDTHS = { ...WAY_WIDTHS, glow: [5, 13], pointedGlow: [6, 15] } as const;
/** The same for the route and for what was walked, which show at any zoom and at any distance. */
const [OWN_EDGE, OWN_LINE] = [9, 5.5];
/** Strength of what is being cut, and of the walks that are not pointed at while one is. */
const FADED = 0.4;
const EVERYWHERE = [1e6, 1e7] as const;
const NOWHERE = [0, 0] as const;
/** Colors of the levels, none for those that are hidden. */
const rampOf = (color: ColorMode, hidden: string[]) =>
  COLORS.flatMap((ink, i) => [...toRgb(ink), hidden.includes(nameOfStep(color, i - 1)) ? 0 : 1]);
const RAMP = rampOf("grade", []);

/** Lines that belong to no tile, with their shape for the zoom where they were last seen. */
interface Own {
  lines: Line[];
  drawn?: Drawn;
}

function placeOf(lines: Line[], zoom: number): Drawn {
  const [[lon, lat]] = lines[0].points;
  const [x, y] = toTile([lon, lat], zoom).map(Math.floor);
  return { zoom, x, y, clip: WHOLE, away: 0, shape: shapeOf(layOut(lines, zoom, x, y)) };
}

const bandOf = (hikes: Hike[]) =>
  linesOf(hikes).map(({ points }): Line => ({ points, levels: () => BAND }));

/**
 * Trails drawn over the relief. MapLibre paints lines on the ground, which stretches them on cliffs
 * and close to the camera. These keep the same width everywhere, on the flat map too, where they
 * have no height.
 */
export class TrailLayer extends GroundLayer {
  readonly id = "trails";
  readonly renderingMode = "3d";

  /** With the ground, and without it for the flat map. */
  private shapes = new Map<boolean, TrailShapes>();
  private glow!: twgl.ProgramInfo;
  private tiles?: TrailTiles;
  private drawn: Drawn[] = [];
  private color: ColorMode = "grade";
  private ramp = RAMP;
  private track: Own = { lines: [] };
  private cut: Own = { lines: [] };
  private walked: Own = { lines: [] };
  private faded: Own = { lines: [] };
  /** The band under the hikes of each tile. */
  private hikes = new Map<Hike[], Own>();
  private pointed: Own = { lines: [] };
  /** Shapes that are no longer shown. */
  private old: Shape[] = [];

  protected prepare(gl: WebGL2RenderingContext) {
    this.glow = createSquareProgram(gl, glowShader);
    this.tiles = new TrailTiles(this.map, gl, this.ground);
  }

  /** Those of a mode, whose programs are only made once it shows. */
  private shapesOf(gl: WebGL2RenderingContext, flat: boolean) {
    let shapes = this.shapes.get(flat);
    if (!shapes) {
      shapes = new TrailShapes(this.map, gl, flat ? null : this.ground);
      this.shapes.set(flat, shapes);
      this.ground.wait();
    }
    return shapes;
  }

  setColor(color: ColorMode, hidden: string[]) {
    this.color = color;
    this.ramp = rampOf(color, hidden);
    this.map?.triggerRepaint();
  }

  /**
   * Shows a route above the other trails, or its bare lines until it is rated. Its ends are faded
   * while they are being cut.
   */
  setTrack(track: Track | undefined, lines: LonLat[][], kept: Kept | null) {
    const [whole, cut] = !track
      ? [lines.map((points): Line => ({ points, levels: () => UNRATED })), []]
      : kept
        ? keptLines(track, kept)
        : [[ratedLine(track)], []];
    this.replace("track", whole);
    this.replace("cut", cut);
  }

  /** Shows what was walked, between pauses, over what matters less for now. */
  setWalked(parts: LonLat[][], faded: LonLat[][] = []) {
    for (const [part, lines] of [
      ["walked", parts],
      ["faded", faded],
    ] as const)
      this.replace(
        part,
        lines
          .filter(({ length }) => length > 1)
          .map((points): Line => ({ points, levels: () => BAND })),
      );
  }

  /** Outlines the ways that belong to hikes. */
  setHikes(tiles: Hike[][]) {
    const before = this.hikes;
    this.hikes = new Map(
      tiles.map((hikes) => [hikes, before.get(hikes) ?? { lines: bandOf(hikes) }]),
    );
    for (const [hikes, { drawn }] of before)
      if (drawn && !this.hikes.has(hikes)) this.old.push(drawn.shape);
    this.map?.triggerRepaint();
  }

  /** The same, more strongly, for those under the pointer. */
  setPointed(hikes: Hike[]) {
    this.replace("pointed", bandOf(hikes));
  }

  private replace(part: "track" | "cut" | "pointed" | "walked" | "faded", lines: Line[]) {
    const { drawn } = this[part];
    if (drawn) this.old.push(drawn.shape);
    this[part] = { lines };
    this.map?.triggerRepaint();
  }

  /**
   * Lays lines out for the zoom, like the tiles of trails. From afar, all their points would be
   * smaller than a pixel. It waits for the zoom to settle.
   */
  private seen(own: Own): Drawn[] {
    if (!own.lines.length) return [];
    const zoom = clamp(Math.floor(this.map.getZoom()), OWN_ZOOM, TRAIL_TILES_ZOOM);
    if (own.drawn && own.drawn.zoom !== zoom && this.map.isZooming()) this.map.triggerRepaint();
    else if (own.drawn?.zoom !== zoom) {
      if (own.drawn) this.old.push(own.drawn.shape);
      own.drawn = placeOf(own.lines, zoom);
    }
    return [own.drawn];
  }

  /**
   * The point of the trails in view that is the closest to the pointer, within some meters of a
   * place and some pixels.
   */
  nearest(place: LonLat, within: number, pointer: { x: number; y: number }, radius: number) {
    return (
      this.tiles?.nearest(
        this.drawn,
        (levels) => !!this.ramp[4 * ((levels >> SHIFTS[this.color]) & LEVEL_BITS) + 3],
        place,
        within,
        pointer,
        radius,
      ) ?? null
    );
  }

  /** On the flat map, everything is as far as the center. */
  private lookFlat(input: CustomRenderMethodInput, gone: number) {
    const { origin, uniforms } = flatViewOf(this.map, input);
    return { origin, places: this.tiles!.places(this.color, () => 1, gone), uniforms };
  }

  private lookOnRelief(gone: number) {
    const {
      ground,
      ground: {
        view,
        view: { origin, uniforms },
      },
    } = this;
    const sight = sightOf(view, ground.range);
    const places = this.tiles!.places(
      this.color,
      (tile) => {
        const [x, y, size] = cornerFrom([0, 0], tile);
        const away = sight([x, y], size);
        return away === null ? null : away / uniforms.u_meters / uniforms.u_reach;
      },
      gone,
    );
    return { origin, places, uniforms: ground.uniforms };
  }

  /**
   * The parts of a way overlap, and would shine twice there. So the opacity of the screen, which
   * nothing uses, first keeps the strongest of them.
   */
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
    drawSquare(gl, this.glow, { u_ink: toRgb(PAPER) }, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const zoom = this.map.getZoom();
    this.drawn = [];
    const flat = !this.map.terrain;
    const shapes = this.shapesOf(gl, flat);
    const own = [...this.seen(this.track), ...this.seen(this.walked)];
    const [cut, faded] = [this.seen(this.cut), this.seen(this.faded)];
    const shown = shownAt(zoom);
    const { strength, reach: fades } = shown ?? { strength: 0, reach: NOWHERE };
    if (!shown && !own.length && !faded.length) return;
    const { program } = shapes;
    const { nearZ, farZ } = input;
    // Trails take long to come, so they are asked for before the ground shows.
    const { origin, places, uniforms } = flat
      ? this.lookFlat(input, fades[1])
      : this.lookOnRelief(fades[1]);
    if (!this.ground.ready) return;
    const pixelRatio = this.map.getPixelRatio();
    const context = gl as unknown as WebGLRenderingContext;

    const glows = (hikes: Own[]) => (shown ? hikes.flatMap((own) => this.seen(own)) : []);
    const [hikes, pointed] = [glows([...this.hikes.values()]), glows([this.pointed])];
    shapes.prepare([...places, ...hikes, ...pointed, ...faded, ...cut, ...own]);
    gl.useProgram(program.program);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    if (flat) gl.disable(gl.DEPTH_TEST);
    twgl.setUniforms(program, {
      ...uniforms,
      u_eyeReach: reachOf(this.map),
      u_viewport: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      u_depth: (-2 * farZ * nearZ) / (farZ - nearZ),
      u_ink: toRgb(OWN_COLOR),
      u_shift: SHIFTS[this.color],
      u_fades: fades,
    });

    const draw = ({ shape, clip, ...tile }: Drawn) => {
      if (!shape.segments) return;
      twgl.setUniforms(program, { u_clip: clip, u_tile: cornerFrom(origin, tile) });
      twgl.setBuffersAndAttributes(context, program, shape.segments);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
    };
    const drawAll = (shown: Drawn[], edge: number, line: number) => {
      for (const [width, isEdge] of [
        [edge, true],
        [line, false],
      ] as const) {
        if (!width) continue;
        twgl.setUniforms(program, { u_width: width * pixelRatio, u_edge: isEdge });
        for (const place of shown) draw(place);
      }
    };
    const grow = ([far, near]: readonly [number, number]) =>
      mix(far, near, clamp((zoom - GROWING[0]) / (GROWING[1] - GROWING[0])));
    if (hikes.length || pointed.length) {
      twgl.setUniforms(program, { u_glow: true, u_opacity: GLOW * strength });
      this.startGlow(gl);
      drawAll(hikes, 0, grow(WIDTHS.glow));
      twgl.setUniforms(program, { u_opacity: POINTED_GLOW * strength });
      drawAll(pointed, 0, grow(WIDTHS.pointedGlow));
      this.endGlow(gl);
      gl.useProgram(program.program);
      gl.depthMask(false);
      if (!flat) gl.enable(gl.DEPTH_TEST);
    }
    twgl.setUniforms(program, { u_glow: false, u_opacity: strength, u_ramp: this.ramp });
    this.drawn = places;
    drawAll(places, grow(WIDTHS.edge), grow(WIDTHS.line));
    twgl.setUniforms(program, { u_fades: EVERYWHERE, u_opacity: FADED, u_ramp: RAMP });
    drawAll(faded, 0, OWN_LINE);
    drawAll(cut, OWN_EDGE, OWN_LINE);
    twgl.setUniforms(program, { u_opacity: 1 });
    drawAll(own, OWN_EDGE, OWN_LINE);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    if (flat) gl.enable(gl.DEPTH_TEST);
    for (const shape of this.old.splice(0)) freeShape(gl, shape);
  }
}
