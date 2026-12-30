import { useEffect, useState } from "react";
import { during } from "./loading.ts";

/**
 * What some work gives: `undefined` until it is known, `null` when it failed. It starts again each time that what it is `about` changes, and
 * the answers to what was asked before no longer count. It can wait for a `pause` in these changes, in milliseconds. The bar at the top of the app shows meanwhile.
 */
export function useAnswer<Answer>(ask: (() => Promise<Answer>) | false, about: unknown[], pause = 0) {
  const [answer, setAnswer] = useState<Answer | null>();
  useEffect(() => {
    setAnswer(undefined);
    if (!ask) return;
    let current = true;
    const keep = (found: Answer | null) => { if (current) setAnswer(() => found); };
    const start = () => during(ask()).then(keep, () => keep(null));
    const timer = pause ? setTimeout(start, pause) : void start();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, about);
  return answer;
}
