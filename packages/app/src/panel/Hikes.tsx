import type { Summary, Track } from "@rando/engine";
import { Clock, MoveHorizontal, TrendingDown, TrendingUp, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { type HikeName, listHikes } from "../data/hikes.ts";
import { rating } from "../data/rating.ts";
import { Elevation } from "../Elevation.tsx";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Picker } from "../ui/picker.tsx";
import { Skeleton } from "../ui/skeleton.tsx";

const PAGE = 30;
/** Shorter routes are links between signposts, not hikes. In metres. */
const SHORTEST = 1000;
/** Zoom from which the hikes of the visible area are listed. */
const LIST_ZOOM = 9;
/** Time without movement before asking for hikes, in milliseconds. */
const PAUSE = 500;

type Rated = { track: Track; summary: Summary } | "failed";

const orders = {
  difficulty: (a: Summary, b: Summary) => a.grade.level - b.grade.level || a.hours - b.hours,
  duration: (a: Summary, b: Summary) => a.hours - b.hours,
  distance: (a: Summary, b: Summary) => a.distance - b.distance,
};
type Order = keyof typeof orders;

const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) =>
  <span className="flex items-center gap-1 [&_svg]:size-4">{icon}{children}</span>;

function HikeRow({ hike, track, summary }: { hike: HikeName; track: Track; summary: Summary }) {
  const { format } = useI18n();
  const { colour, openHike } = useParts("colour", "openHike");
  const show = () => useStore.setState({ preview: track });
  const hide = () => useStore.setState({ preview: null });
  const { grade, hours, distance, ascent, descent } = summary;
  return (
    <button
      className="grid w-full gap-2 px-4 py-3 text-left outline-none hover:bg-accent focus-visible:bg-accent"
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

/** Marked hikes of the visible area, rated one after the other. */
function useHikes(count: number) {
  const { bounds, zoom } = useParts("bounds", "zoom");
  const [hikes, setHikes] = useState<HikeName[] | null>(null);
  const [ratings, setRatings] = useState<ReadonlyMap<number, Rated>>(new Map());

  useEffect(() => {
    if (!bounds || zoom < LIST_ZOOM) {
      setHikes([]);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      listHikes(bounds).then((found) => { if (current) setHikes(found); }, () => useStore.setState({ notice: "hikesFailed" }));
    }, PAUSE);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [bounds, zoom]);

  const wanted = hikes?.slice(0, count);
  useEffect(() => {
    for (const { id } of wanted ?? []) {
      if (ratings.has(id)) continue;
      const keep = (rated: Rated) => setRatings((known) => (known.has(id) ? known : new Map(known).set(id, rated)));
      rating.sketchHike(id).then(keep, () => keep("failed"));
    }
  }, [hikes, count]);
  return { hikes, wanted, ratings };
}

/** Marked hikes of the visible area that suit the user. Nothing is downloaded for it while it is closed. */
export function Hikes() {
  const { t, format } = useI18n();
  const { limits, zoom, toggleList } = useParts("limits", "zoom", "toggleList");
  const [order, setOrder] = useState<Order>("difficulty");
  const [count, setCount] = useState(PAGE);
  const { hikes, wanted, ratings } = useHikes(count);

  const rated = (wanted ?? []).flatMap((hike) => {
    const found = ratings.get(hike.id);
    return found && found !== "failed" && found.summary.distance >= SHORTEST ? [{ hike, ...found }] : [];
  });
  const matching = rated.filter(({ summary }) => summary.grade.level <= limits.grade).sort((a, b) => orders[order](a.summary, b.summary));
  const pending = wanted ? wanted.filter(({ id }) => !ratings.has(id)).length : 3;

  const far = zoom < LIST_ZOOM;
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
