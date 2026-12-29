import { distancesOf, type Track } from "@hikairn/engine";
import { useMemo } from "react";
import { type ColourMode, colourOf, levelAt, runs } from "./colours.ts";

const WIDTH = 1000;
const HEIGHT = 100;
/** Space left over the highest point and under the lowest one. */
const [ABOVE, BELOW] = [2, 6];
/** Smallest height range drawn, so that flat walks look flat, in metres. */
const MIN_RANGE = 200;

/** Elevation along a track, coloured like the map. */
export function Elevation({ track, colour, cursor }: { track: Track; colour: ColourMode; cursor?: number | null }) {
  const { distances, areas } = useMemo(() => {
    const distances = distancesOf(track);
    const [low, high] = track.points.reduce(([min, max], [, , z]) => [Math.min(min, z), Math.max(max, z)], [Infinity, -Infinity]);
    const range = Math.max(MIN_RANGE, high - low);
    const x = (i: number) => ((distances[i] / distances.at(-1)!) * WIDTH).toFixed(1);
    const y = (i: number) => (HEIGHT - BELOW - ((track.points[i][2] - low) / range) * (HEIGHT - ABOVE - BELOW)).toFixed(1);
    const areas = runs(track.grade.length, (i) => levelAt(track, i, colour, distances)).map(({ from, to, key }) => {
      const top = Array.from({ length: to - from + 1 }, (_, k) => `L${x(from + k)} ${y(from + k)}`).join("");
      return <path key={from} d={`M${x(from)} ${HEIGHT}${top}V${HEIGHT}Z`} fill={colourOf(key)} />;
    });
    return { distances, areas };
  }, [track, colour]);
  const at = cursor === null || cursor === undefined ? null : (distances[cursor] / distances.at(-1)!) * WIDTH;
  return (
    <svg className="size-full" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      {areas}
      {at !== null && <line className="stroke-foreground stroke-2" x1={at} x2={at} y1={0} y2={HEIGHT} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
