/**
 * Waiting times before what failed is asked again, in milliseconds: the first one, then twice as
 * long each time, up to the longest.
 */
const [FIRST, LONGEST] = [1000, 120_000];

/** Waits before asking again for what failed so many times in a row, or until the network is back. */
export const pause = (failures: number) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.("online", end);
      resolve();
    };
    const timer = setTimeout(end, Math.min(FIRST * 2 ** (failures - 1), LONGEST));
    globalThis.addEventListener?.("online", end);
  });

/**
 * Asks for something until it comes, as long as it is of use. All that the app loads goes by this
 * rule. It stops once it is of no use.
 */
export async function insist<T>(
  ask: () => Promise<T>,
  useful: () => boolean,
  onFailure = () => {},
): Promise<T | undefined> {
  for (let failures = 1; useful(); failures++) {
    try {
      return await ask();
    } catch (error) {
      console.error(error);
      onFailure();
    }
    await pause(failures);
  }
}
