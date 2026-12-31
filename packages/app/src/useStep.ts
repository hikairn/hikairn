import { hourOf, type LayerName, stepAt, timeOf } from "@hikairn/forecast";
import { useEffect, useState } from "react";
import { useStore } from "./store.ts";

const MINUTE = 60_000;
const thisHour = () => timeOf(hourOf(Date.now()));

/**
 * Time of the forecast: the one that is chosen, or the present hour, which changes while the app
 * stays open.
 */
function useTime() {
  const chosen = useStore((state) => state.forecastTime);
  const [now, setNow] = useState(thisHour);
  useEffect(() => {
    const timer = setInterval(() => setNow(thisHour()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return chosen ?? now;
}

/** The step of a layer of the forecast at that time. */
export const useStep = (layer: LayerName) => stepAt(layer, hourOf(useTime()));
