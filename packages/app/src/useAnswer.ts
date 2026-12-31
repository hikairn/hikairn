import { insist } from "@hikairn/engine";
import { useEffect, useState } from "react";
import { during } from "./loading.ts";

interface Manner {
  /** Waits for a pause in the changes, in milliseconds. */
  pause?: number;
  /** Asks a single time, for a service that shuts out those who insist. */
  once?: boolean;
  /** Goes on giving the last answer until the next one is known. */
  keep?: boolean;
}

/**
 * What some work gives: `undefined` until it is known, `null` when it failed, until it comes at
 * last. It starts again each time that what it is `about` changes, and the answers to what was
 * asked before no longer count. The bar at the top of the app shows meanwhile.
 */
export function useAnswer<Answer>(
  ask: (() => Promise<Answer>) | false,
  about: unknown[],
  { pause = 0, once = false, keep = false }: Manner = {},
) {
  const [answer, setAnswer] = useState<Answer | null>();
  useEffect(() => {
    if (!keep) setAnswer(undefined);
    if (!ask) return;
    let current = true;
    const fail = () => {
      if (!current) return;
      setAnswer((last) => (keep && last) || null);
      if (once) current = false;
    };
    const start = () =>
      insist(
        () => during(ask()),
        () => current,
        fail,
      ).then((found) => {
        if (current && found !== undefined) setAnswer(() => found);
      });
    const timer = pause ? setTimeout(start, pause) : void start();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, about);
  return answer;
}
