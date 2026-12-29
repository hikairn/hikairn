import type { LonLat, Summary, Track } from "@hikairn/engine";
import pLimit from "p-limit";
import { useEffect, useMemo, useState } from "react";
import { once } from "../data/fetch.ts";
import type { Hike } from "../data/hikes.ts";
import { rating } from "../data/rating.ts";
import { Elevation } from "../Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { during } from "../loading.ts";
import { distanceTo, isSeen } from "../map/area.ts";
import { HIKE_ZOOM, useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Figures } from "./Figures.tsx";
import { ROW } from "./row.ts";
import { ListHead } from "./ListHead.tsx";

const PAGE = 30;
const SKETCHES_KEPT = 200;
/** Shorter routes are links between signposts, not hikes. In metres. */
const SHORTEST = 1000;

/** Hikes worked out at the same time, for the list never to hold back the one that is opened. */
const turns = pLimit(4);
/** The list changes with each part of the map that comes, and must not work out the same hikes again. */
const sketch = once((id: number) => during(turns(() => rating.sketchHike(id))), SKETCHES_KEPT);

type Rated = { track: Track; summary: Summary } | "failed";

const orders = {
  difficulty: (a: Summary, b: Summary) => a.grade.level - b.grade.level || a.hours - b.hours,
  duration: (a: Summary, b: Summary) => a.hours - b.hours,
  distance: (a: Summary, b: Summary) => a.distance - b.distance,
};
type Order = keyof typeof orders;

/** A hike, whose name shows before it is rated. */
function HikeRow({ hike, track, summary }: { hike: Hike; track?: Track; summary?: Summary }) {
  const { colour, openHike } = useParts("colour", "openHike");
  const pointed = useStore((state) => state.pointed.some(({ id }) => id === hike.id));
  const show = () => useStore.setState({ preview: track ?? null });
  const hide = () => useStore.setState({ preview: null });
  return (
    <button
      className={ROW} data-pointed={pointed || undefined}
      onClick={() => openHike(hike, track)} onPointerEnter={show} onPointerLeave={hide} onFocus={show} onBlur={hide}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="font-semibold wrap-anywhere">{hike.name}</span>
        {summary ? <Level scale="T" level={summary.grade.level} atLeast={summary.grade.estimated > 0} /> : <Skeleton className="h-6 w-8" />}
      </span>
      {track ? <span className="h-8"><Elevation track={track} colour={colour === "exposure" ? "grade" : colour} /></span> : <Skeleton className="h-8" />}
      {summary ? <Figures summary={summary} /> : <Skeleton className="h-4 w-1/2" />}
    </button>
  );
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Marked hikes with a part in view, from the centre outwards, the first ones being rated one after the other. */
function useRatedHikes(count: number) {
  const { hikes: known, area, zoom } = useParts("hikes", "area", "zoom");
  const [ratings, setRatings] = useState<ReadonlyMap<number, Rated>>(new Map());
  const hikes = useMemo(() => {
    if (zoom < HIKE_ZOOM) return [];
    const middle: LonLat = [mean(area.map(([lon]) => lon)), mean(area.map(([, lat]) => lat))];
    return known?.filter((hike) => isSeen(hike, area)).map((hike) => ({ hike, away: distanceTo(hike, middle) })).sort((a, b) => a.away - b.away).map(({ hike }) => hike) ?? null;
  }, [known, area, zoom]);
  const wanted = useMemo(() => hikes?.slice(0, count), [hikes, count]);
  useEffect(() => {
    for (const { id } of wanted ?? []) {
      if (ratings.has(id)) continue;
      const keep = (rated: Rated) => setRatings((known) => (known.has(id) ? known : new Map(known).set(id, rated)));
      sketch(id).then(keep, () => keep("failed"));
    }
  }, [wanted]);
  return { hikes, wanted, ratings };
}

/** Marked hikes in view that suit the user. */
export function Hikes() {
  const { t, format } = useI18n();
  const { range, zoom } = useParts("range", "zoom");
  const [order, setOrder] = useState<Order>("difficulty");
  const [count, setCount] = useState(PAGE);
  const { hikes, wanted, ratings } = useRatedHikes(count);

  const rated = useMemo(() => (wanted ?? []).flatMap((hike) => {
    const found = ratings.get(hike.id);
    return found && found !== "failed" && found.summary.distance >= SHORTEST ? [{ hike, ...found }] : [];
  }), [wanted, ratings]);
  const matching = useMemo(() => {
    const [least, most] = range.grade;
    return rated.filter(({ summary }) => summary.grade.level >= least && summary.grade.level <= most).sort((a, b) => orders[order](a.summary, b.summary));
  }, [rated, range, order]);
  const waiting = wanted?.filter(({ id }) => !ratings.has(id)) ?? [];
  const pending = !wanted || waiting.length > 0;

  const far = zoom < HIKE_ZOOM;
  const title = far ? t.zoomForHikes : pending && !matching.length ? t.loadingHikes : t.hikesWithin(matching.length);
  return (
    <>
      <ListHead title={title}>
        {!far && (
          <Picker
            label={t.sortBy} value={order} onChange={setOrder}
            options={(Object.keys(orders) as Order[]).map((value) => ({ value, label: t[value] }))}
          />
        )}
      </ListHead>
      <ul>{[...matching, ...waiting.map((hike) => ({ hike }))].map((row) => <li key={row.hike.id}><HikeRow {...row} /></li>)}</ul>
      {!wanted && [0, 1, 2].map((i) => (
        <div key={i} className="grid gap-3 px-edge py-4"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-8" /><Skeleton className="h-4 w-1/2" /></div>
      ))}
      <div className="grid gap-3 px-edge py-4 text-muted-foreground empty:hidden">
        {!far && hikes?.length === 0 && <p>{t.noHikes}</p>}
        {rated.length > matching.length && <p>{t.hikesBeyond(format.number(rated.length - matching.length))}</p>}
        {matching.length > 0 && <p className="text-xs">{t.exposureLater}</p>}
        {hikes && hikes.length > count && !pending && <Button variant="secondary" onClick={() => setCount(count + PAGE)}>{t.showMore}</Button>}
      </div>
    </>
  );
}
