import { clamp, modulo, type Place, squareOf, TILE_SIZE } from "@hikairn/engine";
import { LEVELS, SPAN } from "./groundShaders.ts";
import { LOOKED } from "./shadeShaders.ts";

/**
 * How far ahead of the ground under the camera each window is, at most, in tiles. Further, it would
 * leave out what is close.
 */
const AHEAD = 1;

/**
 * The ground kept around the camera: a square of as many tiles at each level, so that it gets
 * coarser with the distance.
 */
export class Windows {
  readonly finest: number;
  /** North west tile of the window of each level, the finest first. */
  readonly origins: [x: number, y: number][];

  /** From the ground at the center of the view and the one under the camera, the world being 1 wide. */
  constructor(finest: number, ...places: [center: number[], camera: number[]]) {
    this.finest = finest;
    // A flat map ends before the poles.
    const [center, camera] = places.map(([x, y]) => [x, clamp(y)]);
    this.origins = Array.from({ length: LEVELS }, (_, level) => {
      const tiles = 2 ** (finest - level);
      // The way to the center gets short on coarse levels, so there is always one that holds the
      // ground under the camera.
      const ahead = center.map((to, i) => (to - camera[i]) * tiles);
      const kept = AHEAD / Math.max(...ahead.map(Math.abs), AHEAD);
      const [west, north] = camera.map((from, i) =>
        Math.round(from * tiles + ahead[i] * kept - SPAN / 2),
      );
      return [west, north];
    });
  }

  private holds({ zoom, x, y }: Place) {
    if (zoom < 0) return false;
    const [west, north] = this.origins[this.finest - zoom];
    return (
      x >= west && x < west + SPAN && y >= north && y < north + SPAN && y >= 0 && y < 2 ** zoom
    );
  }

  /** All that the windows hold, in the order of the shaders, or `null` out of the world. */
  places() {
    return this.origins.flatMap(([west, north], level) =>
      squareOf(west, north, SPAN).map(([x, y]) => {
        const place = { zoom: this.finest - level, x, y };
        return this.holds(place) ? place : null;
      }),
    );
  }

  /**
   * A piece is the same in every copy of the world, side by side. This is its place in the one that
   * the window of its level crosses.
   */
  copyOf({ zoom, x, y }: Place): Place {
    const [west] = this.origins[this.finest - zoom];
    return { zoom, x: west + modulo(x - west, 2 ** zoom), y };
  }

  /** Where a place of the world is in the window of each level, in pixels. */
  from(x: number, y: number) {
    return this.origins.flatMap(([west, north], level) => {
      const tiles = 2 ** (this.finest - level);
      return [(x * tiles - west) * TILE_SIZE, (y * tiles - north) * TILE_SIZE];
    });
  }

  /** The place itself and those that hold it, the finest first. */
  *around({ zoom, x, y }: Place) {
    for (
      let level = Math.min(zoom, this.finest);
      level > this.finest - LEVELS && level >= 0;
      level--
    ) {
      const place = {
        zoom: level,
        x: Math.floor(x / 2 ** (zoom - level)),
        y: Math.floor(y / 2 ** (zoom - level)),
      };
      if (this.holds(place)) yield place;
    }
  }

  /** The ground that the light of a piece looks at: from its sides on, always coarser and further. */
  *lookedAtFrom({ zoom, x, y }: Place) {
    const beyond = LOOKED / TILE_SIZE;
    for (let level = zoom - 1; level > this.finest - LEVELS && level >= 0; level--) {
      const size = 2 ** (level - zoom);
      for (let row = Math.floor(y * size - beyond); row < (y + 1) * size + beyond; row++) {
        for (
          let column = Math.floor(x * size - beyond);
          column < (x + 1) * size + beyond;
          column++
        ) {
          const place = { zoom: level, x: column, y: row };
          if (this.holds(place)) yield place;
        }
      }
    }
  }
}
