import { insist, modulo, numberOf, type Place } from "@hikairn/engine";
import pLimit from "p-limit";

interface Settings<T> {
  /** Loads a tile, or `null` where there is nothing. */
  load: (place: Place) => Promise<T | null>;
  /** How fine a tile can be made now. It is made again once it can be finer. */
  detail?: (place: Place) => number;
  /** Called when something more is there. */
  ready: () => void;
  free?: (value: T) => void;
  /** Tiles loaded at the same time. */
  atOnce: number;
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
  private queue: ReturnType<typeof pLimit>;
  private settings: Settings<T>;

  constructor(settings: Settings<T>) {
    this.settings = settings;
    this.queue = pLimit(settings.atOnce);
  }

  /** What a tile holds, `null` when there is nothing there, or `undefined` as long as nobody knows. */
  get(place: Place) {
    return this.held.get(numberOf(place));
  }

  /** Whether a tile is on its way for the first time, rather than out of reach. */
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
    if (wanted.size === this.wanted.size && [...wanted].every(([key, place]) => this.wanted.has(key) && !this.outdated(key, place))) return;
    this.wanted = wanted;
    for (const [key, place] of this.wanted) {
      const value = this.held.get(key);
      if (value === undefined || this.outdated(key, place)) this.load(key, place);
      if (value === undefined) continue;
      this.held.delete(key);
      this.held.set(key, value);
    }
    this.forget();
  }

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

  private async load(key: number, place: Place) {
    if (this.coming.has(key)) return;
    this.coming.add(key);
    const { zoom, x, y } = place;
    while (this.lacks(key, place)) {
      let detail = 0;
      const value = await insist(() => this.queue(() => {
        detail = this.detailOf(place);
        return this.lacks(key, place) ? this.settings.load({ zoom, x: modulo(x, 2 ** zoom), y }) : undefined;
      }), () => this.lacks(key, place), () => {
        this.failed.add(key);
        this.settings.ready();
      });
      if (value === undefined) continue;
      this.failed.delete(key);
      const before = this.held.get(key);
      this.held.set(key, value);
      this.made.set(key, detail);
      if (before) this.settings.free?.(before);
      this.forget();
      this.settings.ready();
    }
    this.coming.delete(key);
    this.failed.delete(key);
  }
}
