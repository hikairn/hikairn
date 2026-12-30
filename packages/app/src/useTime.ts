import { useEffect, useState } from "react";
import { useStore } from "./store.ts";

const [MINUTE, HOUR] = [60_000, 3_600_000];
const thisHour = () => Math.floor(Date.now() / HOUR) * HOUR;

/** Time that the map shows: the one that is chosen, or the present hour, which changes while the app stays open. */
export function useTime() {
  const moment = useStore((state) => state.moment);
  const [now, setNow] = useState(thisHour);
  useEffect(() => {
    const timer = setInterval(() => setNow(thisHour()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return moment ?? now;
}
