import type { Map as MapLibre } from "maplibre-gl";

/** Shares the work between the pictures, as much in each as the graphics card can do in time. */
export class Pace {
  private map: MapLibre;
  private gl: WebGL2RenderingContext;
  /** Tells when the card is done with the picture before the last. It is always one behind when it works well. */
  private done: WebGLSync | null = null;
  private late = false;
  /** Pieces of work for a picture, then those that are left for this one. */
  private share = 1;
  private left = 1;

  constructor(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.gl = gl;
  }

  /** To call once at the start of each picture. */
  next() {
    const { gl, done } = this;
    this.late = !!done && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED;
    gl.deleteSync(done);
    this.done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    // Twice as much as long as the card keeps up and all of it is used, and half as much when it is late. So it suits any card.
    if (this.late) this.share = Math.max(1, this.share >> 1);
    else if (!this.left) this.share *= 2;
    this.left = this.share;
  }

  /** How many of some pieces of work to do in this picture: none while a card that is late moves the map. */
  take(asked: number) {
    const taken = this.late && this.map.isMoving() ? 0 : Math.min(asked, this.left);
    this.left -= taken;
    return taken;
  }
}
