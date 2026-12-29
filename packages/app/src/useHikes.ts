import type { Bounds } from "@rando/engine";
import { useEffect, useRef } from "react";
import { rating } from "./data/rating.ts";
import { HIKE_ZOOM, useParts, useStore } from "./store.ts";

/** Time without movement before asking for hikes, in milliseconds. */
const PAUSE = 500;

const contains = ([west, south, east, north]: Bounds, [left, bottom, right, top]: Bounds) => west <= left && south <= bottom && right <= east && top <= north;

/** Keeps the hikes of the place that is looked at. */
export function useHikes() {
  const { bounds, zoom } = useParts("bounds", "zoom");
  const known = useRef<Bounds | null>(null);
  useEffect(() => {
    if (!bounds || zoom < HIKE_ZOOM || (known.current && contains(known.current, bounds))) return;
    let current = true;
    const timer = setTimeout(() => rating.listHikes(bounds).then((hikes) => {
      if (!current) return;
      known.current = bounds;
      useStore.setState({ hikes });
    }, () => { if (useStore.getState().listOpen) useStore.setState({ notice: "hikesFailed" }); }), PAUSE);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [bounds, zoom]);
}
