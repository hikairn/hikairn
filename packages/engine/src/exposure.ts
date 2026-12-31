import { start } from "@hikairn/wasm";
import type { Grid, Heights } from "./relief.ts";
import { pixelMeters, TILE_SIZE, toTile } from "./tiles.ts";
import { type LonLat, middleOf } from "./track.ts";

/**
 * Heights of free fall that start levels E1, E2, E3 and E4, in meters. Half of those who fall from
 * 12 to 20 m die.
 */
export const FALLS = [2, 5, 15, 50] as const;
/**
 * Meters of height that friction takes from a fall for each meter it crosses, as for rocks on
 * grass. A fall only starts on slopes over 31 degrees.
 */
const FRICTION = 0.6;
/** Possible error in the position of a mapped trail, in meters. */
const TRACK_ERROR = 5;
/**
 * How far around a way the relief is loaded, in meters. A fall that goes further counts as at least
 * what it was until there.
 */
export const EXPOSURE_MARGIN = 150;

/** Tiles of relief that the compiled code holds, with the falls that it followed there, 1.5 MB each. */
const ROOM = 16;

/** Follows falls, each a single time as long as its relief is held. */
class Falls {
  private code = start((column, row) => this.placeOf(this.grid.tileAt(column, row)));
  private grid!: Grid;
  /** Where the code holds each tile, the one used last at the end. */
  private places = new Map<Float32Array, number>();
  private spare: number[] = [];

  constructor() {
    this.code.setRules(...FALLS, FRICTION);
  }

  /** The code, once it reads this relief. */
  on(grid: Grid) {
    if (grid === this.grid) return this.code;
    this.grid = grid;
    this.code.forgetTiles();
    for (const [tile, place] of this.places) {
      if (this.places.size <= ROOM) break;
      this.places.delete(tile);
      this.spare.push(place);
    }
    return this.code;
  }

  private placeOf(tile?: Float32Array) {
    if (!tile) return 0;
    const { code, places } = this;
    let place = places.get(tile);
    if (place === undefined) {
      place = this.spare.pop() ?? code.addTile();
      new Float32Array(code.memory.buffer, place, tile.length).set(tile);
      code.clearFalls(place);
    }
    places.delete(tile);
    places.set(tile, place);
    return place;
  }
}
let falls: Falls | undefined;

interface Exposure {
  /** Levels on each side of who walks there, wherever the trail really is, then on the very line. */
  left: number;
  right: number;
  mapped: number;
  /** Whether all of what could be fallen is known. */
  whole: boolean;
}

/** Worst exposure along a short segment: that of every pixel where the trail can be. */
export function exposureAlong(heights: Heights, from: LonLat, to: LonLat): Exposure {
  const middle = middleOf(from, to);
  const grid = heights.gridAt(middle);
  if (!grid) return { left: 0, right: 0, mapped: 0, whole: false };
  const pixel = pixelMeters(middle[1], grid.zoom);
  const [[fromX, fromY], [toX, toY]] = [from, to].map((point) =>
    toTile(point, grid.zoom).map((place) => place * TILE_SIZE),
  );
  const { look, left, right, mapped, known } = (falls ??= new Falls()).on(grid);
  look(fromX, fromY, toX, toY, TRACK_ERROR / pixel, pixel);
  return { left: left.value, right: right.value, mapped: mapped.value, whole: known.value === 1 };
}
