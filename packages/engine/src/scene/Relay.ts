/**
 * What can be laid on the ground: pictures that come little by little, and that take room on the
 * graphics card.
 */
interface Held {
  /** Whether some of what is asked for is on its way. */
  readonly waits: boolean;
  free(): void;
}

/**
 * What is laid on the ground. The next one only takes its place once it is there, so nothing
 * blinks.
 */
export class Relay<T extends Held> {
  shown?: T;
  private next?: T;

  /** Changes what is laid, or takes it away. */
  lay(next: T | undefined) {
    this.next?.free();
    this.next = next;
    if (!next || !this.shown) this.replace();
  }

  private replace() {
    this.shown?.free();
    this.shown = this.next;
    this.next = undefined;
  }

  /** Lets both ask for what the view needs. */
  follow(ask: (one: T) => void) {
    for (const one of [this.shown, this.next]) if (one) ask(one);
    if (this.next && !this.next.waits) this.replace();
  }
}
