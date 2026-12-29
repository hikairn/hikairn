import type { Map as MapLibre } from "maplibre-gl";

/** Time between two pictures under which a movement looks smooth, in milliseconds. */
const SMOOTH = 25;
/** Slow pictures in a row after which the next ones get lighter. A single one is often some ground that comes in. */
const IN_A_ROW = 3;
/** Fewest pixels drawn for a point of the screen. */
const COARSEST = 1;
/** Pixels for a point that are won back after a movement that kept up. */
const STEP = 0.25;
/** Time without any movement after which the picture is drawn with all its pixels, in milliseconds. A finger often comes back sooner. */
const REST = 150;

/**
 * Follows the graphics card. While the map moves, each picture has as many pixels as the card can draw in time, and all of them once it
 * rests. Only a card that is late counts, as a page that is late would not get faster with fewer pixels.
 */
export class Pace {
  /** Whether the card is still busy with the picture before the last. It is always one behind when it works well. */
  private late = false;
  private map: MapLibre;
  private gl: WebGL2RenderingContext;
  /** Tells when the card is done with each of the last pictures. */
  private done: WebGLSync[] = [];
  private last = 0;
  private slow: number[] = [];
  /** Pieces of work for a picture, then those that are left for this one. */
  private share = 1;
  private left = 1;
  /** Pixels for a point of the screen: all of them, then as many as the card can draw in a movement. */
  private readonly finest: number;
  private possible: number;
  private keptUp = true;
  private moving = false;

  constructor(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.gl = gl;
    this.finest = map.getPixelRatio();
    this.possible = this.finest;
    const draw = map._render.bind(map);
    // The size has to change right before a picture, or an empty one would show.
    map._render = (time) => {
      this.look();
      this.resize(this.moving ? this.possible : this.finest);
      const drawn = draw(time);
      this.done.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
      return drawn;
    };
    let rest: ReturnType<typeof setTimeout>;
    map.on("movestart", () => {
      clearTimeout(rest);
      if (this.moving) return;
      this.moving = this.keptUp = true;
    });
    map.on("moveend", () => {
      clearTimeout(rest);
      rest = setTimeout(() => {
        this.moving = false;
        if (this.keptUp) this.possible = Math.min(this.possible + STEP, this.finest);
        map.triggerRepaint();
      }, REST);
    });
    map.once("remove", () => clearTimeout(rest));
  }

  /** How many of some pieces of work to do in this picture: none while a card that is late moves the map. */
  take(asked: number) {
    const taken = this.late && this.map.isMoving() ? 0 : Math.min(asked, this.left);
    this.left -= taken;
    return taken;
  }

  /** To call before each picture. */
  private look() {
    const { gl, done, last } = this;
    this.last = performance.now();
    const before = done.length > 1 ? done.shift()! : null;
    this.late = !!before && gl.getSyncParameter(before, gl.SYNC_STATUS) !== gl.SIGNALED;
    gl.deleteSync(before);
    // Twice as much as long as the card keeps up and all of it is used, and half as much when it is late. So it suits any card.
    if (this.late) this.share = Math.max(1, this.share >> 1);
    else if (!this.left) this.share *= 2;
    this.left = this.share;
    const between = this.last - last;
    this.slow = this.late && between > SMOOTH ? [...this.slow, between] : [];
    if (this.slow.length < IN_A_ROW) return;
    // The time that a picture takes goes with its number of pixels.
    if (this.moving) this.possible = Math.max(COARSEST, this.map.getPixelRatio() * Math.sqrt(SMOOTH / Math.min(...this.slow)));
    this.slow = [];
    this.keptUp = false;
  }

  /** MapLibre would take a change of size for a movement, and end the one of the finger. */
  private resize(ratio: number) {
    const { map } = this;
    if (map.getPixelRatio() === ratio) return;
    map["_overridePixelRatio"] = ratio;
    map._resizeInternal(false);
  }
}
