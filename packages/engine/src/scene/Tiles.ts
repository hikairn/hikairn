import { insist, modulo, numberOf, type Place } from "@hikairn/engine";
import PQueue from "p-queue";

/** What one worker makes for the map, the first ones to make first. */
const TURNS = ["ground", "forecast", "parks", "mapped", "rated", "hikes", "buildings", "reception"] as const;
/** More tiles than any of these ever wants. */
const MANY = 1000;
/** Tiles of the ground loaded at the same time, then those of all that lies on it. With few, the coarsest ones arrive and show first. */
const [groundQueue, mapQueue] = [new PQueue({ concurrency: 6 }), new PQueue({ concurrency: 6 })];
/** Phone reception takes long and has its own worker, so it holds nothing else back. The next picture loads what it needs while one is worked out. */
const receptionQueue = new PQueue({ concurrency: 2 });
const queueOf = (turn: (typeof TURNS)[number]) => (turn === "ground" ? groundQueue : turn === "reception" ? receptionQueue : mapQueue);
let held = false;
/** The ground goes first. Without the pieces around it, a piece has no light. */
function takeTurns() {
  const wait = held || groundQueue.size + groundQueue.pending > 0;
  for (const queue of [mapQueue, receptionQueue]) if (wait) queue.pause(); else queue.start();
}
for (const change of ["add", "idle"] as const) groundQueue.addEventListener(change, takeTurns);
/** Makes all that lies on the ground wait while a hand moves the map, as a phone then needs its processor to draw, or no longer. */
export function hold(wait: boolean) {
  held = wait;
  takeTurns();
}
/** What has come for the map and waits to be let in, with its place in `TURNS`. */
const arrivals: { turn: number; enter: () => void }[] = [];
/** Lets in some of what has come, as the graphics card can only take so much for each picture. Says whether some is left. */
export function letIn(take: (asked: number) => number) {
  arrivals.sort((a, b) => a.turn - b.turn);
  for (const { enter } of arrivals.splice(0, take(arrivals.length))) enter();
  return arrivals.length > 0;
}
let instances = 0;

/** What some tiles are for the map, or a queue of their own for what is not drawn. */
export type Turn = (typeof TURNS)[number] | PQueue;

interface Settings<T> {
  /** Loads a tile, or `null` where there is nothing. */
  load: (place: Place) => Promise<T | null>;
  /** How fine a tile can be made now. It is made again once it can be finer. */
  detail?: (place: Place) => number;
  /** Called when something more is there, with it, or when something waits to be let in. */
  ready: (value?: T | null) => void;
  free?: (value: T) => void;
  turn: Turn;
  /** Most tiles kept. Those of a view that has more are left out, the last ones first. Without it, as many stay out of view as there are in view. */
  room?: number;
}

/** Loads tiles as long as they are in view, asks again for those that failed, and forgets those left the longest ago. */
export class Tiles<T> {
  private held = new Map<number, T | null>();
  private wanted = new Map<number, Place>();
  /** How fine those that are held were made. */
  private made = new Map<number, number>();
  private coming = new Set<number>();
  /** Those whose last request failed. */
  private failed = new Set<number>();
  /** Those that wait for their turn. */
  private inLine = new Set<number>();
  private name = instances++;
  private queue: PQueue;
  private turn: number;
  /** Whether what comes is for the graphics card. */
  private paced: boolean;
  private settings: Settings<T>;

  constructor(settings: Settings<T>) {
    this.settings = settings;
    const { turn } = settings;
    this.paced = typeof turn === "string";
    [this.queue, this.turn] = typeof turn === "string" ? [queueOf(turn), TURNS.indexOf(turn)] : [turn, 0];
  }

  /** What a tile holds, `null` when there is nothing there, or `undefined` as long as nobody knows. */
  get(place: Place) {
    return this.held.get(numberOf(place));
  }

  /** Whether a tile is loading for the first time. One that failed does not count. */
  awaits(place: Place) {
    const key = numberOf(place);
    return this.wanted.has(key) && !this.held.has(key) && !this.failed.has(key);
  }

  /** Whether a tile in view could not be had. */
  get failing() {
    return [...this.failed].some((key) => this.wanted.has(key));
  }

  /** Whether some of those in view are on their way. */
  get waiting() {
    return [...this.wanted.values()].some((place) => this.awaits(place));
  }

  get inView() {
    return [...this.wanted.keys()].map((key) => this.held.get(key)).filter((value) => value !== undefined && value !== null);
  }

  /** Says which tiles are in view, the first ones to load first. */
  want(places: Place[]) {
    const { room = Infinity } = this.settings;
    const wanted = new Map<number, Place>();
    for (const place of places) if (wanted.size < room) wanted.set(numberOf(place), place);
    const last = [...this.wanted.keys()];
    if (wanted.size === last.length && [...wanted].every(([key, place], i) => key === last[i] && !this.outdated(key, place))) return;
    this.wanted = wanted;
    for (const key of this.inLine) if (wanted.has(key)) this.queue.setPriority(this.nameOf(key), this.priorityOf(key));
    for (const [key, place] of this.wanted) {
      const value = this.held.get(key);
      if (value === undefined || this.outdated(key, place)) this.load(key, place);
      if (value === undefined) continue;
      this.held.delete(key);
      this.held.set(key, value);
    }
    this.forget();
  }

  private nameOf = (key: number) => `${this.name}/${key}`;
  /** The first ones that are wanted go first, after all that matters more. */
  private priorityOf = (key: number) => -this.turn * MANY - [...this.wanted.keys()].indexOf(key);
  private detailOf = (place: Place) => this.settings.detail?.(place) ?? 0;
  private outdated = (key: number, place: Place) => this.held.has(key) && this.made.get(key)! < this.detailOf(place);
  private lacks = (key: number, place: Place) => this.wanted.has(key) && (!this.held.has(key) || this.outdated(key, place));

  clear() {
    this.wanted.clear();
    this.forget(0);
  }

  private forget(room = this.settings.room ?? 2 * this.wanted.size) {
    let held = [...this.held.values()].filter((value) => value !== null).length;
    for (const [key, value] of this.held) {
      if (held <= room) return;
      if (this.wanted.has(key)) continue;
      this.held.delete(key);
      this.made.delete(key);
      if (value === null) continue;
      held--;
      this.settings.free?.(value);
    }
  }

  /** Does something once its turn comes. */
  private line<R>(key: number, work: () => Promise<R>) {
    this.inLine.add(key);
    return this.queue.add(() => {
      this.inLine.delete(key);
      return work();
    }, { id: this.nameOf(key), priority: this.priorityOf(key) });
  }

  private async load(key: number, place: Place) {
    if (this.coming.has(key)) return;
    this.coming.add(key);
    const { zoom, x, y } = place;
    while (this.lacks(key, place)) {
      let detail = 0;
      const value = await insist(() => this.line(key, async () => {
        detail = this.detailOf(place);
        return this.lacks(key, place) ? this.settings.load({ zoom, x: modulo(x, 2 ** zoom), y }) : undefined;
      }), () => this.lacks(key, place), () => {
        this.failed.add(key);
        this.settings.ready();
      });
      if (value === undefined) continue;
      if (value && this.paced) {
        const entered = new Promise<void>((enter) => arrivals.push({ turn: this.turn, enter }));
        this.settings.ready();
        await entered;
      }
      this.failed.delete(key);
      const before = this.held.get(key);
      this.held.set(key, value);
      this.made.set(key, detail);
      if (before) this.settings.free?.(before);
      this.forget();
      this.settings.ready(value);
    }
    this.coming.delete(key);
    this.failed.delete(key);
  }
}
