import { hoursOf, insist, type LonLat, type Summary, type Track, USUAL_PACE } from "@hikairn/engine";
import pLimit from "p-limit";
import { Suspense, useEffect, useMemo, useState } from "react";
import { once } from "../data/fetch.ts";
import type { Hike } from "../data/hikes.ts";
import { rating } from "../data/rating.ts";
import { Elevation } from "../Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { suits } from "../limits.ts";
import { during, later } from "../loading.ts";
import { distanceTo, isSeen } from "../map/area.ts";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { HikeRow } from "./HikeRow.tsx";
import { ListHead } from "./ListHead.tsx";
import { FIRST_ZOOM } from "../zooms.ts";

const Like = later(async () => (await import("./Like.tsx")).Like);

/** Hikes rated at first, then each time that more are asked for. */
const PAGE = 30;
/** Shorter routes are links between signposts, not hikes. In meters. */
const SHORTEST = 1000;

/** Hikes worked out at the same time, for the list never to hold back the one that is opened. */
const AT_ONCE = 4;
const turns = pLimit(AT_ONCE);
/** The list changes with each part of the map that comes, and must not work out the same hikes again. */
const sketch = once((id: number) => during(rating.sketchHike(id)));

type Rated = { track: Track; summary: Summary } | "failed";

/** Which hike lasts longer. Any pace gives the same order. */
const byDuration = (a: Summary, b: Summary) => hoursOf(a, USUAL_PACE) - hoursOf(b, USUAL_PACE);

const orders = {
  difficulty: (a: Summary, b: Summary) => a.grade.level - b.grade.level || byDuration(a, b),
  duration: byDuration,
  distance: (a: Summary, b: Summary) => a.distance - b.distance,
};
type Order = keyof typeof orders;

/** A hike, whose name shows before it is rated. */
function RatedRow({ hike, track, summary }: { hike: Hike; track?: Track; summary?: Summary }) {
  const { color, openHike } = useParts("color", "openHike");
  const pointed = useStore((state) => state.pointed.some(({ id }) => id === hike.id));
  const show = () => useStore.setState({ preview: track ?? null });
  const hide = () => useStore.setState({ preview: null });
  return (
    <HikeRow
      action={<Suspense><Like hike={hike} track={track} /></Suspense>} heading={hike.name} walk={summary && { ...summary, level: summary.grade.level, estimated: summary.grade.estimated > 0 }} data-pointed={pointed || undefined}
      onClick={() => openHike(hike, track)} onPointerEnter={show} onPointerLeave={hide} onFocus={show} onBlur={hide}
    >
      {track ? <span className="h-8"><Elevation track={track} color={color === "exposure" ? "grade" : color} /></span> : <Skeleton className="h-8" />}
    </HikeRow>
  );
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Marked hikes with a part in view, from the center outward, the first ones being rated one after the other. */
function useRatedHikes(count: number) {
  const { hikes: known, area, zoom } = useParts("hikes", "area", "zoom");
  const [ratings, setRatings] = useState<ReadonlyMap<number, Rated>>(new Map());
  const hikes = useMemo(() => {
    if (zoom < FIRST_ZOOM) return [];
    const middle: LonLat = [mean(area.map(([lon]) => lon)), mean(area.map(([, lat]) => lat))];
    return known?.filter((hike) => isSeen(hike, area)).map((hike) => ({ hike, away: distanceTo(hike, middle) })).sort((a, b) => a.away - b.away).map(({ hike }) => hike) ?? null;
  }, [known, area, zoom]);
  const wanted = useMemo(() => hikes?.slice(0, count), [hikes, count]);
  useEffect(() => {
    let current = true;
    for (const { id } of wanted ?? []) {
      if (typeof ratings.get(id) === "object") continue;
      const keep = (rated: Rated) => { if (current) setRatings((known) => new Map(known).set(id, rated)); };
      insist(() => turns(async () => (current ? sketch(id) : undefined)), () => current, () => keep("failed")).then((rated) => { if (rated) keep(rated); });
    }
    return () => { current = false; };
  }, [wanted]);
  return { hikes, wanted, ratings };
}

/** Marked hikes in view that suit the user. */
export function Hikes() {
  const { t, format } = useI18n();
  const { range, pace, zoom } = useParts("range", "pace", "zoom");
  const [order, setOrder] = useState<Order>("difficulty");
  const [count, setCount] = useState(PAGE);
  const { hikes, wanted, ratings } = useRatedHikes(count);

  const rated = useMemo(() => (wanted ?? []).flatMap((hike) => {
    const found = ratings.get(hike.id);
    return found && found !== "failed" && found.summary.distance >= SHORTEST ? [{ hike, ...found }] : [];
  }), [wanted, ratings]);
  const matching = useMemo(
    () => rated.filter(({ summary }) => suits(summary, range, pace)).sort((a, b) => orders[order](a.summary, b.summary)),
    [rated, range, pace, order],
  );
  const waiting = wanted?.filter(({ id }) => !ratings.has(id)) ?? [];
  const pending = !wanted || waiting.length > 0;

  const far = zoom < FIRST_ZOOM;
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
      <ul>{[...matching, ...waiting.map((hike) => ({ hike }))].map((row) => <li key={row.hike.id}><RatedRow {...row} /></li>)}</ul>
      {!wanted && [0, 1, 2].map((i) => (
        <HikeRow key={i} disabled heading={<Skeleton className="h-6 w-48" />}><Skeleton className="h-8" /></HikeRow>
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
