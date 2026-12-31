import {
  clamp,
  cornerFrom,
  FINEST,
  fromTile,
  latitudeAt,
  metersAcross,
  modulo,
  numberOf,
  partOf,
  type Place,
  quartersOf,
  squareOf,
  TILE_SIZE,
} from "@hikairn/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import { Air } from "./air.ts";
import { cameraGround, centerGround } from "./camera.ts";
import { Cover, COVERS } from "./Cover.ts";
import { Lighting } from "./Lighting.ts";
import { Forecast } from "./Forecast.ts";
import { exposureOf, type Look, toRgb } from "./look.ts";
import { type Known, tellRelief } from "./MapRelief.ts";
import { hold, letIn, Pace } from "./pacing.ts";
import { type Placed, Pieces } from "./Pieces.ts";
import { allCompiled } from "./programs.ts";
import type { CoverSource, ForecastSource, GroundSource, ReliefUnder, Sun } from "./source.ts";
import { directionOf, sunAt, USUAL_ALTITUDE, usualSun } from "./sun.ts";
import { type ReliefShown, Surface } from "./Surface.ts";
import { type View, viewOf } from "./view.ts";
import { Windows } from "./Windows.ts";
import { clearAll } from "./Tiles.ts";

/**
 * Zooms between which the eye gets used to the light. The whole Earth shows both day and night, and
 * no eye gets used to both.
 */
const USED = [3, 10] as const;
/** Zooms between which the ground is kept around the center of the view, then under the camera. */
const CLOSE = [9, 10] as const;
/**
 * Where a tile is in the piece that lights it: its corner, its width, then the picture of the
 * piece, or -1 where no light is worked out.
 */
const UNLIT = [0, 0, 1, -1];

/** What a tile shows of the ground. */
interface Shows {
  /** What its heights come from, or `null` as long as nothing is known there. */
  heights: string | null;
  /**
   * For the shaders: what lights each quarter, one after the other, then where it is in the
   * forecast, and its width in meters.
   */
  uniforms: { u_pieces: number[]; u_forecastPlace: number[]; u_tileMeters: number };
  /** Both, for those who keep what they read of it. */
  state: string;
}

const placeIn = (tile: Place, picture?: Place & { layer: number }) =>
  picture ? [...partOf(tile, picture), picture.layer] : UNLIT;

/**
 * The relief around the camera and the light it gets. Every piece belongs to a fixed place of the
 * world, so its light stays the same when the camera moves, turns or zooms.
 */
export class Ground implements Known {
  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private pieces?: Pieces;
  private lighting!: Lighting;
  private pace?: Pace;
  /** Whether some light may have to be worked out. */
  private stale = true;
  /** How many times what the tiles show of the ground was told. */
  version = 0;
  private windows!: Windows;
  /** Picture of each piece of the windows, or -1. */
  private layers: number[] = [];
  /** Highest ground in the windows, in meters. */
  private highest = 0;
  /** Tiles and windows for which the ground was asked last. */
  private followed?: Surface["tiles"];
  private held = "";
  /** Whether what follows still suits the ground and the tiles. */
  private told = false;
  /** What each tile shows of the ground. */
  private shows = new Map<string, Shows>();
  /** Lowest and highest ground in view, in meters. */
  range: readonly [low: number, high: number] = [0, 0];
  surface!: Surface;
  private air!: Air;
  /** Colors laid on it, from the first one to the one above. */
  private covers: Cover[] = [];
  private covering: (CoverSource | null)[] = Array(COVERS).fill(null);
  forecast!: Forecast;
  private forecasting: ForecastSource | null = null;
  /** The view in relief of this picture, and all that shaders need to draw the ground in it. */
  view!: View;
  uniforms: object = {};
  /** Whether the programs are. */
  private prepared = false;
  /**
   * Whether there is something to draw: each part of the view has some lit relief, or none that can
   * be had now. Finer relief comes later.
   */
  ready = false;
  /** Time chosen for the light, or nothing for the usual morning. */
  private moment: number | null = null;
  private look!: Look;
  readonly source: GroundSource;

  /** Called each time that the ground shows, after there was nothing. */
  onShown?: () => void;

  constructor(source: GroundSource) {
    this.source = source;
  }

  /** To call before the map draws, then each time that something changes. */
  set(moment: number | null, look: Look) {
    this.moment = moment;
    this.look = look;
    this.stale = true;
    this.map?.triggerRepaint();
  }

  /** Lays a color on it in one of the places for them, or takes it away. */
  setCover(place: number, source: CoverSource | null) {
    this.covering[place] = source;
    this.covers[place]?.lay(source);
  }

  /** What the shaders need to lay these colors in a view. */
  covered(view: Parameters<Cover["look"]>[0]) {
    const looks = this.covers.map((cover) =>
      cover.look(view, this.map.getZoom(), this.surface.tiles),
    );
    return {
      u_covers: looks.map(({ cover }) => cover),
      u_coverPictures: looks.map(({ picture }) => picture),
    };
  }

  /** Lays a layer of the forecast on it, or takes it away. */
  setForecast(source: ForecastSource | null) {
    this.forecasting = source;
    this.forecast?.lay(source);
  }

  start(map: MapLibre, gl: WebGL2RenderingContext) {
    if (this.gl === gl) return;
    this.map = map;
    this.gl = gl;
    this.wait();
    gl.getExtension("EXT_color_buffer_float");
    this.pieces = new Pieces(gl, this.source, () => map.triggerRepaint());
    map.once("remove", clearAll);
    map.on("movestart", ({ originalEvent }) => hold(!!originalEvent));
    for (const end of ["moveend", "remove"] as const) map.on(end, () => hold(false));
    this.lighting = new Lighting(gl, this.pieces);
    this.pace = new Pace(map, gl);
    this.air = new Air(gl);
    this.surface = new Surface(map, gl, this);
    this.covers = this.covering.map((source) => {
      const cover = new Cover(gl, () => map.triggerRepaint());
      cover.lay(source);
      return cover;
    });
    this.forecast = new Forecast(gl, () => {
      this.told = false;
      map.triggerRepaint();
    });
    this.forecast.lay(this.forecasting);
  }

  /**
   * To call by a layer that has just started to compile its programs. Nothing shows until they can
   * be used.
   */
  wait() {
    this.ready = false;
    this.prepared = false;
    this.map.getCanvas().style.opacity = "0";
  }

  /** To call before drawing: follows the camera and lights what has just come into view. */
  update(input: CustomRenderMethodInput) {
    const { map, gl, pieces } = this;
    if (!gl || !pieces) return;
    this.pace!.next();
    const center = centerGround(map);
    // From far away, the camera is above what it looks at.
    const close = this.between(...CLOSE);
    const camera = cameraGround(map).map((from, i) => center[i] + (from - center[i]) * close);
    // The zoom of a globe seen from over a pole goes under 0.
    this.windows = new Windows(clamp(Math.ceil(map.getZoom()), 0, FINEST), center, camera);
    this.surface.look();
    // Those who load what lies on the ground need it at once. The flat map shows no sky.
    if (map.terrain) this.view = viewOf(map, input);
    const moved = this.follow(pieces);
    if (letIn(this.take)) map.triggerRepaint();
    const received = pieces.receive();
    if (received || moved) {
      tellRelief(map, received);
      this.stale = true;
      this.told = false;
      const held = this.windows.places().map((place) => place && pieces.at(place));
      this.layers = held.map((piece) => piece?.layer ?? -1);
      this.highest = Math.max(...held.map((piece) => piece?.high ?? 0));
    }
    // Shaders are compiled in the background while the relief is on its way, so the page never
    // stops.
    if (!this.prepared) {
      if (!allCompiled(gl)) return map.triggerRepaint();
      this.air.start(USUAL_ALTITUDE);
      this.prepared = true;
    }
    if (this.stale) this.light(pieces);
    if (!this.ready) {
      const { found, awaited } = this.shown();
      this.ready = !awaited && found.every(({ lit }) => lit);
      if (!this.ready) return map.triggerRepaint();
      map.getCanvas().style.opacity = "";
      this.onShown?.();
    }
    if (!this.told) this.tell(pieces);
    this.surface.drawNamed(this.relief);
    if (!map.terrain) return;
    const uniforms = { ...this.uniformsAt(this.view.origin), ...this.view.uniforms };
    this.uniforms = { ...uniforms, ...this.air.look(uniforms) };
  }

  /** How many of some pieces of work to do in this picture, for the graphics card to keep up. */
  take = (asked: number) => this.pace!.take(asked);

  /** Asks for what the view shows and for what its light looks at. Says whether that changed. */
  private follow(pieces: Pieces) {
    const { tiles } = this.surface;
    const held = `${this.windows.finest}/${this.windows.origins}`;
    if (held === this.held && tiles === this.followed) return false;
    this.held = held;
    this.followed = tiles;
    // Many quarters are in the same piece.
    const finest = new Map(
      this.quarters()
        .flatMap((quarter) => [...this.windows.around(quarter)].slice(0, 1))
        .map((place) => [numberOf(place), place]),
    );
    const wanted = [...finest.values()].flatMap((place) => [
      place,
      ...this.windows.lookedAtFrom(place),
    ]);
    pieces.want(wanted.sort((a, b) => a.zoom - b.zoom));
    return true;
  }

  /** What the surface is drawn from. */
  private get relief(): ReliefShown {
    return {
      finest: this.windows.finest,
      stateOf: (tile) => this.on(tile).heights,
      uniforms: (origin) => this.uniformsAt(origin),
    };
  }

  /** Works out what is read at each picture, once for all those where nothing changes. */
  private tell(pieces: Pieces) {
    this.told = true;
    this.range = pieces.range;
    this.version++;
    this.forecast.follow(this.surface.tiles);
    this.shows = new Map(
      this.surface.tiles.map((tile) => {
        const relief = this.reliefUnder(tile);
        const heights = relief && `${relief.zoom}:${relief.beside.map(Number)}`;
        const lit = quartersOf(tile).map((quarter) => this.under(quarter, true));
        const uniforms = {
          u_pieces: lit.flatMap((piece) => placeIn(tile, piece)),
          u_forecastPlace: placeIn(tile, this.forecast.at(tile)),
          u_tileMeters: metersAcross(tile),
        };
        return [
          tile.key,
          { heights, uniforms, state: `${heights}/${lit.map((piece) => piece?.lit!.at)}` },
        ];
      }),
    );
    this.surface.draw(this.relief);
  }

  /**
   * Lights some of what the view shows: what has no light first, then the oldest. A piece gets it
   * from the ground that is there, then again once all that its light looks at has come.
   */
  private light(pieces: Pieces) {
    const {
      moment,
      windows: { finest },
    } = this;
    const lacks = (piece: Placed) =>
      [...this.windows.lookedAtFrom(this.windows.copyOf(piece))].some(
        (place) => pieces.at(place) === undefined,
      );
    const queue = this.shown()
      .found.filter((piece) => piece.lit?.moment !== moment || (piece.lit!.partly && !lacks(piece)))
      .sort((a, b) => (a.lit?.at ?? 0) - (b.lit?.at ?? 0) || b.zoom - a.zoom);
    const now = queue.slice(0, this.take(queue.length));
    for (const piece of now) {
      this.lighting.light(piece, moment, {
        ...this.uniformsOf(this.windows.copyOf(piece)),
        u_ownLevel: finest - piece.zoom,
      });
      piece.lit!.partly = lacks(piece);
    }
    if (now.length) this.told = false;
    this.stale = queue.length > now.length;
    if (this.stale) this.map.triggerRepaint();
  }

  /**
   * The place of a tile and those that hold it, the finest first, or nothing before the first
   * picture.
   */
  private around = (tile: Place) => [...(this.windows?.around(tile) ?? [])];

  get tiles() {
    return this.surface.tiles;
  }

  /**
   * The finest piece that is there under a tile, and that has its light if it must. Its place is in
   * the same copy of the world, as each has its own.
   */
  under(tile: Place, lit = false) {
    for (const place of this.around(tile)) {
      const piece = this.pieces!.at(place);
      if (piece && (piece.lit || !lit)) return { ...piece, ...place };
    }
  }

  /** Whether a finer relief than the one that is there is on its way. */
  awaits(tile: Place) {
    const places = this.around(tile);
    const there = places.findIndex((place) => this.pieces!.at(place));
    return places
      .slice(0, there < 0 ? undefined : there)
      .some((place) => this.pieces!.awaits(place));
  }

  /**
   * The finest relief that is there under a tile, for all that reads it. With `settled`, nothing as
   * long as a finer one is on its way.
   */
  reliefUnder(tile: Place, settled = false): ReliefUnder | null {
    for (const place of this.windows.around(tile)) {
      const around = squareOf(place.x - 1, place.y - 1, 3).map(([x, y]) => ({
        zoom: place.zoom,
        x,
        y,
      }));
      if (settled && around.some((other) => this.pieces!.awaits(other))) return null;
      if (this.pieces!.at(place))
        return { zoom: place.zoom, beside: around.map((other) => !!this.pieces!.at(other)) };
    }
    return null;
  }

  /** From 0 at a zoom, and before it, to 1 at another. */
  private between = (from: number, to: number) => clamp((this.map.getZoom() - from) / (to - from));

  /** The quarters of the tiles of the map, as wide as a piece each. */
  private quarters() {
    return this.surface.tiles.flatMap(quartersOf);
  }

  /**
   * The finest piece that is there for each quarter of the tiles of the map, and whether some
   * quarter still waits for its first one.
   */
  private shown() {
    const found = new Set<Placed>();
    let awaited = !this.surface.tiles.length;
    for (const quarter of this.quarters()) {
      const piece = this.around(quarter)
        .map((place) => this.pieces!.at(place))
        .find((piece) => piece);
      if (piece) found.add(piece);
      else awaited ||= this.awaits(quarter);
    }
    return { found: [...found], awaited };
  }

  /** What a tile of the view shows. */
  on = ({ key }: { key: string }) => this.shows.get(key)!;

  private sunAt(place: readonly [number, number]): Sun {
    const lonLat = fromTile([modulo(place[0], 1), place[1]], 0);
    return this.moment === null ? usualSun(lonLat[1]) : sunAt(this.moment, lonLat);
  }

  /** What the shaders need to light a piece. */
  private uniformsOf = (place: Place) => {
    const [x, y, size] = cornerFrom([0, 0], place);
    return { ...this.uniformsAt([x, y]), u_southernSun: directionOf(this.sunAt([x, y + size])) };
  };

  /** What the shaders need to read the ground around a place of the world. */
  uniformsAt([x, y]: readonly [number, number]) {
    const { pieces, look } = this;
    const sun = this.sunAt([x, y]);
    const [east, south, up] = directionOf(sun);
    const latitude = latitudeAt(y);
    const [sin, cos] = [Math.sin(latitude), Math.cos(latitude)];
    return {
      u_sunSide: [east, south, up],
      u_heights: pieces!.heights,
      u_linearHeights: pieces!.linearHeights,
      u_level: this.windows.finest - this.map.getZoom() + 1,
      u_lights: pieces!.lights,
      u_waters: pieces!.water,
      u_origin: y,
      u_pixels: TILE_SIZE * 2 ** this.windows.finest,
      u_windows: this.windows.from(x, y),
      u_layers: this.layers,
      u_highest: this.highest,
      u_usualSun: this.moment === null ? [east, south, up] : [0, 0, 0],
      u_sunward: [east, up * sin - south * cos, up * cos + south * sin],
      ...this.air.uniforms(this.air.exposureAt(sun.altitude) ** this.between(...USED)),
      u_exposed: exposureOf(look),
      u_airShown: look.air,
      u_wall: toRgb(look.wall),
      u_snowColor: toRgb(look.snow),
      u_contour: toRgb(look.contours.color),
      u_contours: look.contours.at(this.map.getZoom()),
    };
  }
}
