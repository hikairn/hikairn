import { modulo, type Place } from "@hikairn/engine";
import pLimit from "p-limit";

/** Waiting time before what failed is asked again, in milliseconds. */
const RETRY = 5000;

/** What is kept out of view, for each thing in view. The only rule for all that the map draws: tiles, relief on the graphics card, and what MapLibre holds. */
export const SPARE = 0.5;

/** More than the finest zoom. */
const ZOOMS = 32;
/** A number for each tile, shared by the copies of the world side by side. */
const keyOf = ({ zoom, x, y }: Place) => (y * 2 ** zoom + modulo(x, 2 ** zoom)) * ZOOMS + zoom;

interface Settings<T> {
  /** Loads a tile, or `null` where there is nothing. */
  load: (place: Place) => Promise<T | null>;
  /** Called when something more is there. */
  ready: () => void;
  free?: (value: T) => void;
  /** Tiles loaded at the same time. */
  atOnce: number;
  /** Most that there is a place for at this moment. */
  places?: () => number;
}

/** Loads tiles as long as they are in view, asks again for those that failed, and forgets those left the longest ago. */
export class Tiles<T> {
  private held = new Map<number, T | null>();
  private wanted = new Map<number, Place>();
  private coming = new Set<number>();
  /** Those whose last request failed. */
  private failed = new Set<number>();
  private queue: ReturnType<typeof pLimit>;
  private settings: Settings<T>;

  constructor(settings: Settings<T>) {
    this.settings = settings;
    this.queue = pLimit(settings.atOnce);
  }

  /** What a tile holds, `null` when there is nothing there, or `undefined` as long as nobody knows. */
  get(place: Place) {
    return this.held.get(keyOf(place));
  }

  /** Whether a tile is on its way for the first time, rather than out of reach. */
  awaits(place: Place) {
    const key = keyOf(place);
    return this.wanted.has(key) && !this.held.has(key) && !this.failed.has(key);
  }

  /** Whether a tile in view could not be had. */
  get failing() {
    return [...this.failed].some((key) => this.wanted.has(key));
  }

  get inView() {
    return [...this.wanted.keys()].map((key) => this.held.get(key)).filter((value) => value !== undefined && value !== null);
  }

  /** Says which tiles are in view, the first ones to load first. */
  want(places: Place[]) {
    this.wanted = new Map(places.map((place) => [keyOf(place), place]));
    for (const [key, place] of this.wanted) {
      const value = this.held.get(key);
      if (value === undefined) {
        this.load(key, place);
        continue;
      }
      this.held.delete(key);
      this.held.set(key, value);
    }
    this.forget();
  }

  /** Tiles worth keeping: those that are in view, and those that may come back. */
  get room() {
    return Math.ceil((1 + SPARE) * this.wanted.size);
  }

  get inViewCount() {
    return this.wanted.size;
  }

  /** All that is there, in view or not. */
  get all() {
    return [...this.held.values()].filter((value) => value !== null);
  }

  clear() {
    this.wanted.clear();
    this.forget(0);
  }

  private forget(room = Math.min(this.room, this.settings.places?.() ?? Infinity)) {
    let held = this.all.length;
    for (const [key, value] of this.held) {
      if (held <= room) return;
      if (this.wanted.has(key)) continue;
      this.held.delete(key);
      if (value === null) continue;
      held--;
      this.settings.free?.(value);
    }
  }

  private async load(key: number, { zoom, x, y }: Place) {
    if (this.coming.has(key)) return;
    this.coming.add(key);
    while (this.wanted.has(key) && !this.held.has(key)) {
      try {
        const value = await this.queue(() => (this.wanted.has(key) ? this.settings.load({ zoom, x: modulo(x, 2 ** zoom), y }) : undefined));
        if (value === undefined) continue;
        this.failed.delete(key);
        this.held.set(key, value);
        this.forget();
        this.settings.ready();
      } catch {
        this.failed.add(key);
        this.settings.ready();
        await new Promise((resolve) => setTimeout(resolve, RETRY));
      }
    }
    this.coming.delete(key);
    this.failed.delete(key);
  }
}
