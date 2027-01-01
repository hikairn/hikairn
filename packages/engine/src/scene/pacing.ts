import type { Map as MapLibre } from "maplibre-gl";
import PQueue from "p-queue";

// Who works first, how much at once, what waits while a hand moves the map, and how much enters
// each picture.

/** What one worker makes for the map, the first ones to make first. */
const TURNS = [
  "ground",
  "forecast",
  "parks",
  "mapped",
  "rated",
  "hikes",
  "buildings",
  "reception",
] as const;
/**
 * Tiles of the ground loaded at the same time, then those of all that lies on it. With few, the
 * coarsest ones arrive and show first.
 */
const [groundQueue, mapQueue] = [new PQueue({ concurrency: 6 }), new PQueue({ concurrency: 6 })];
/**
 * Phone reception takes long and has its own worker, so it holds nothing else back. The next
 * picture loads what it needs while one is worked out.
 */
const receptionQueue = new PQueue({ concurrency: 2 });
/** What has a queue of its own, all the rest sharing that of the map. */
const OWN: { [turn in Turn & string]?: PQueue } = {
  ground: groundQueue,
  reception: receptionQueue,
};
/** What some tiles are for the map, or a queue of their own for what is not drawn. */
export type Turn = (typeof TURNS)[number] | PQueue;
/** The queue of some tiles, when their turn comes in it, and whether they are for the graphics card. */
export function lineOf(turn: Turn) {
  if (typeof turn !== "string") return { queue: turn, turn: 0, paced: false };
  return {
    queue: OWN[turn] ?? mapQueue,
    turn: TURNS.indexOf(turn),
    paced: true,
  };
}
/** The ground goes first, as all the rest lies on it. */
function takeTurns() {
  for (const queue of [mapQueue, receptionQueue])
    if (groundQueue.size + groundQueue.pending) queue.pause();
    else queue.start();
}
for (const change of ["add", "idle"] as const) groundQueue.addEventListener(change, takeTurns);

/**
 * Whether a hand moves the map. A phone then needs its processor to draw, so only what nothing
 * stands in for is loaded.
 */
let busy = false;
/** What to do once the hand lets go. */
const later = new Set<() => void>();
export function hold(wait: boolean) {
  busy = wait;
  if (wait) return;
  for (const resume of later) resume();
  later.clear();
}
/** Leaves something for when the hand lets go. Says no when there is none. */
export function leave(resume: () => void) {
  if (busy) later.add(resume);
  return busy;
}

/** What has come for the map and waits to be let in, with its place in `TURNS`. */
const arrivals: { turn: number; enter: () => void }[] = [];
/** Waits to be let in. */
export const enter = (turn: number) => new Promise<void>((enter) => arrivals.push({ turn, enter }));
/**
 * Lets in some of what has come, as the graphics card can only take so much for each picture. Says
 * whether some is left.
 */
export function letIn(take: (asked: number) => number) {
  arrivals.sort((a, b) => a.turn - b.turn);
  for (const { enter } of arrivals.splice(0, take(arrivals.length))) enter();
  return arrivals.length > 0;
}

/** Shares the work between the pictures, as much in each as the graphics card can do in time. */
export class Pace {
  private map: MapLibre;
  private gl: WebGL2RenderingContext;
  /**
   * Tells when the card is done with the picture before the last. It is always one behind when it
   * works well.
   */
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
    // Twice as much as long as the card keeps up and all of it is used, and half as much when it is
    // late. So it suits any card.
    if (this.late) this.share = Math.max(1, this.share >> 1);
    else if (!this.left) this.share *= 2;
    this.left = this.share;
  }

  /**
   * How many of some pieces of work to do in this picture: none while a card that is late moves the
   * map.
   */
  take(asked: number) {
    const taken = this.late && this.map.isMoving() ? 0 : Math.min(asked, this.left);
    this.left -= taken;
    return taken;
  }
}
