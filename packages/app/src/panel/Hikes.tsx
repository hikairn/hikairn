import type { LonLat, Summary, Track } from "@rando/engine";
import { Clock, MoveHorizontal, TrendingDown, TrendingUp, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Hike } from "../data/hikes.ts";
import { rating } from "../data/rating.ts";
import { Elevation } from "../Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { distanceTo, isSeen } from "../map/area.ts";
import { HIKE_ZOOM, useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";

const PAGE = 30;
/** Shorter routes are links between signposts, not hikes. In metres. */
const SHORTEST = 1000;

type Rated = { track: Track; summary: Summary } | "failed";

const orders = {
  difficulty: (a: Summary, b: Summary) => a.grade.level - b.grade.level || a.hours - b.hours,
  duration: (a: Summary, b: Summary) => a.hours - b.hours,
  distance: (a: Summary, b: Summary) => a.distance - b.distance,
};
type Order = keyof typeof orders;

const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) =>
  <span className="flex items-center gap-1 [&_svg]:size-4">{icon}{children}</span>;

function HikeRow({ hike, track, summary }: { hike: Hike; track: Track; summary: Summary }) {
  const { format } = useI18n();
  const { colour, openHike } = useParts("colour", "openHike");
  const pointed = useStore((state) => state.pointed.some(({ id }) => id === hike.id));
  const show = () => useStore.setState({ preview: track });
  const hide = () => useStore.setState({ preview: null });
  const { grade, hours, distance, ascent, descent } = summary;
  return (
    <button
      className="grid w-full gap-2 px-4 py-3 text-left outline-none hover:bg-accent focus-visible:bg-accent data-pointed:bg-accent" data-pointed={pointed || undefined}
      onClick={() => openHike(hike)} onPointerEnter={show} onPointerLeave={hide} onFocus={show} onBlur={hide}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="font-semibold wrap-anywhere">{hike.name}</span>
        <Level scale="T" level={grade.level} prefix={grade.estimated ? "≥ " : ""} />
      </span>
      <span className="h-8"><Elevation track={track} colour={colour === "exposure" ? "grade" : colour} /></span>
      <span className="flex gap-4 text-xs text-muted-foreground tabular-nums">
        <Fact icon={<Clock />}>{format.hours(hours)}</Fact>
        <Fact icon={<MoveHorizontal />}>{format.length(distance)}</Fact>
        {descent > ascent ? <Fact icon={<TrendingDown />}>{format.metres(descent)}</Fact> : <Fact icon={<TrendingUp />}>{format.metres(ascent)}</Fact>}
      </span>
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
      rating.sketchHike(id).then(keep, () => keep("failed"));
    }
  }, [wanted]);
  return { hikes, wanted, ratings };
}

/** Marked hikes in view that suit the user. The map shows the same ones. */
export function Hikes() {
  const { t, format } = useI18n();
  const { range, zoom, toggleList } = useParts("range", "zoom", "toggleList");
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
  useEffect(() => {
    useStore.setState({ listed: matching.map(({ hike }) => hike) });
    return () => useStore.setState({ listed: [] }) as void;
  }, [matching]);
  const pending = wanted ? wanted.filter(({ id }) => !ratings.has(id)).length : 3;

  const far = zoom < HIKE_ZOOM;
  const title = far ? t.zoomForHikes : pending && !matching.length ? t.loadingHikes : t.hikesWithin(matching.length);
  return (
    <section>
      <div className="sticky top-0 z-1 flex items-center gap-2 border-b bg-background p-2 pl-4">
        <h2 className="mr-auto font-semibold">{title}</h2>
        {!far && (
          <Picker
            label={t.sortBy} value={order} onChange={setOrder}
            options={(Object.keys(orders) as Order[]).map((value) => ({ value, label: t[value] }))}
          />
        )}
        <Button variant="ghost" size="icon" aria-label={t.close} title={t.close} onClick={toggleList}><X /></Button>
      </div>
      <ul>{matching.map((row) => <li key={row.hike.id}><HikeRow {...row} /></li>)}</ul>
      {Array.from({ length: Math.min(pending, 3) }, (_, i) => (
        <div key={i} className="grid gap-2 px-4 py-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-8" /><Skeleton className="h-4 w-1/2" /></div>
      ))}
      <div className="grid gap-3 px-4 py-3 text-muted-foreground empty:hidden">
        {!far && hikes?.length === 0 && <p>{t.noHikes}</p>}
        {rated.length > matching.length && <p>{t.hikesBeyond(format.number(rated.length - matching.length))}</p>}
        {matching.length > 0 && <p className="text-xs">{t.exposureLater}</p>}
        {hikes && hikes.length > count && !pending && <Button variant="secondary" onClick={() => setCount(count + PAGE)}>{t.showMore}</Button>}
      </div>
    </section>
  );
}
