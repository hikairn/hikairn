import { hourOf, type LayerName, stepOf, timeOf } from "@hikairn/forecast";
import { useEffect, useState } from "react";
import { useStore } from "./store.ts";

const MINUTE = 60_000;
const thisHour = () => timeOf(hourOf(Date.now()));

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

/** The step of a layer of the forecast at that time. */
export const useStep = (layer: LayerName) => stepOf(layer, hourOf(useTime()));
