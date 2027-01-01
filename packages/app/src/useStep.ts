import { hourOf, type LayerName, stepAt, timeOf } from "@hikairn/forecast";
import { useEffect, useState } from "react";
import { useStore } from "./store.ts";

const MINUTE = 60_000;
const thisHour = () => timeOf(hourOf(Date.now()));

/** The present hour, which changes while the app stays open. */
function useNow() {
  const [now, setNow] = useState(thisHour);
  useEffect(() => {
    const timer = setInterval(() => setNow(thisHour()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The step of a layer of the forecast that shows: at the time that is chosen, or the present one. */
export function useStep(layer: LayerName) {
  const chosen = useStore((state) => state.forecastTime);
  const now = useNow();
  // What is over no longer shows.
  return stepAt(layer, hourOf(Math.max(chosen ?? now, now)));
}

/** The time that is chosen for a layer of the forecast, unless its step is over. */
export function useChosen(layer: LayerName) {
  const chosen = useStore((state) => state.forecastTime);
  const step = useStep(layer);
  return chosen !== null && stepAt(layer, hourOf(chosen)) === step ? chosen : null;
}
