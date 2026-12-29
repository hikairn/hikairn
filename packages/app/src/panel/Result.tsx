import { boundsOf, distancesOf, type Limits, type Passage, summarise, toGpx, type Track } from "@hikairn/engine";
import { ArrowLeftRight, Ban, Bookmark, CircleCheck, CircleHelp, CloudSun, Download, type LucideIcon, Navigation, Repeat, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { askPhone, onPhone } from "../data/phone.ts";
import { type Hourly, loadForecast } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { during } from "../loading.ts";
import { limitsOf, type Selection, useParts, useStore } from "../store.ts";
import { useRecord } from "../useOuting.ts";
import { Button } from "../ui/button.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";
import { daysOf, judge } from "./conditions.ts";
import { Answer } from "./Answer.tsx";
import { Card } from "./Card.tsx";
import { AllFigures } from "./Figures.tsx";
import { Notes } from "./Notes.tsx";
import { Profile } from "./Profile.tsx";
import { Weather } from "./Weather.tsx";
import { Weight } from "./Weight.tsx";

/** What a kind of difficulty comes to, beside its title. */
const Rating = ({ children }: { children: ReactNode }) => <span className="flex items-center gap-2 font-medium">{children}</span>;

function download(name: string, content: string) {
  if (onPhone) return askPhone({ type: "share", name, content });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/gpx+xml" }));
  link.download = `${name}.gpx`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** What stands in for a block until it is known. */
const Waiting = ({ title }: { title?: string }) => <Card title={title}><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></Card>;
const WaitingAnswer = () => <div className="grid gap-3"><Skeleton className="h-5" /><Skeleton className="h-5 w-3/4" /></div>;
function WaitingRatings() {
  const { t } = useI18n();
  return <><Waiting title={t.grade} /><Waiting title={t.exposure} /><Waiting title={t.orientation} /></>;
}

/** A hike under its name. The rest comes as it is worked out. */
export function Result({ name, saved, track, rough, needs }: Selection) {
  const { t } = useI18n();
  const { toggleSaved, rename } = useParts("toggleSaved", "rename");
  const title = name ?? t.route;
  const ready = track && !rough;

  return (
    <div className="grid gap-4 p-edge">
      <div className="-mt-1.5 -mr-2 flex items-start gap-1">
        <h2 className="mr-auto min-w-0 flex-1 pt-1.5 text-xl font-semibold text-balance wrap-anywhere">
          {saved ? (
            <input
              key={saved}
              className="-ml-1 w-full rounded-sm px-1 outline-none hover:bg-accent focus:bg-accent" aria-label={t.name} title={t.name} defaultValue={title}
              onBlur={({ target }) => rename(target.value.trim())} onKeyDown={({ key, currentTarget }) => { if (key === "Enter") currentTarget.blur(); }}
            />
          ) : title}
        </h2>
        <Button variant="ghost" size="icon" aria-pressed={!!saved} aria-label={saved ? t.unsave : t.save} title={saved ? t.unsave : t.save} disabled={!ready} onClick={() => toggleSaved(title)}>
          <Bookmark className={saved && "fill-current"} />
        </Button>
        <Button variant="ghost" size="icon" aria-label={t.exportGpx} title={t.exportGpx} disabled={!ready} onClick={() => download(title, toGpx(title, track!.points))}><Download /></Button>
        <Button variant="ghost" size="icon" aria-label={t.close} title={t.close} onClick={useStore.getState().close}><X /></Button>
      </div>
      {track ? <Details name={title} track={track} rough={!!rough} needs={needs} /> : (
        <>
          <WaitingAnswer />
          <Card><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div></Card>
          <Card title={t.profile}><Skeleton className="h-24" /></Card>
          <WaitingRatings />
        </>
      )}
    </div>
  );
}

/** Answers whether a hike suits the user, then explains each rating. */
function Details({ name, track, rough, needs }: { name: string; track: Track; rough: boolean; needs?: Limits }) {
  const { t, format } = useI18n();
  const { range, stops, outing, goBack } = useParts("range", "stops", "outing", "goBack");
  const record = useRecord();
  const limits = limitsOf(range);
  const open = stops.length > 1 && stops[0].join() !== stops.at(-1)!.join();
  const summary = useMemo(() => summarise(track), [track]);
  const distances = useMemo(() => distancesOf(track), [track]);
  const [forecast, setForecast] = useState<Hourly | null>();
  const [day, setDay] = useState(0);
  const [part, setPart] = useState<"difficulty" | "weather">("difficulty");

  useEffect(() => {
    if (rough) return;
    let current = true;
    setForecast(undefined);
    const top = track.points.reduce((highest, point) => (point[2] > highest[2] ? point : highest));
    during(loadForecast(top))
      .then((loaded) => { if (current) setForecast(loaded); }, () => { if (current) setForecast(null); });
    return () => { current = false; };
  }, [track, rough]);

  const { grade, exposure } = summary;
  const at = ({ from }: Passage) => format.kilometre(distances[from]);
  const showPassage = ({ from, to }: Passage) => useStore.setState({ focus: { bounds: boundsOf(track.points.slice(from, to + 1)) }, cursor: from });
  const passageButton = (passage: Passage) =>
    <Button variant="link" className="h-auto p-0" onClick={() => showPassage(passage)}>{t.showPassage}</Button>;
  const gradeName = `T${grade.level}`;
  const conditions = forecast && judge(forecast, day, summary.highest, t, format);

  const conditionsAnswer = forecast
    ? t.verdictOn(format.day(daysOf(forecast)[day]), t.verdicts[conditions!.verdict])
    : forecast === null && t.weatherFailed;

  const excess = [
    grade.level > limits.grade && t.tooHard(gradeName, `T${limits.grade}`),
    (exposure.level ?? 0) > limits.exposure && t.tooExposed(`E${exposure.level}`, `E${limits.exposure}`),
  ].filter((reason) => reason !== false);
  const uncertain = grade.estimated > 0 || exposure.unknown > 0 || exposure.atLeast;

  return (
    <>
      {rough ? <WaitingAnswer /> : <ul className="grid gap-3">
        <Answer icon={excess.length ? TriangleAlert : uncertain ? CircleHelp : CircleCheck}><strong>{excess.length ? t.beyondLimits : uncertain ? t.withinKnownLimits : t.withinLimits}</strong> {excess.join(" ")}</Answer>
        {forecast === undefined && <li><Skeleton className="h-5" /></li>}
        {conditionsAnswer && <Answer icon={CloudSun}>{conditions?.verdict === "against" ? <strong>{conditionsAnswer}</strong> : conditionsAnswer}</Answer>}
        {needs && <Answer icon={Ban}>{t.blocked(`T${needs.grade}, E${needs.exposure}`)}</Answer>}
      </ul>}
      {onPhone && !outing && !rough && <Button onClick={() => record({ name, track })}><Navigation />{t.follow}</Button>}
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => goBack(false)}><Repeat />{t.closeLoop}</Button>
          <Button variant="secondary" className="flex-1" onClick={() => goBack(true)}><ArrowLeftRight />{t.sameWayBack}</Button>
        </div>
      )}
      <Card>
        <AllFigures summary={summary} />
        <Weight />
      </Card>
      <Card title={t.profile}><Profile track={track} /></Card>
      <ToggleGroup type="single" outline className="w-full" value={part} onValueChange={(value) => value && setPart(value as typeof part)}>
        {(["difficulty", "weather"] as const).map((name) => <ToggleGroupItem key={name} value={name} className="flex-1">{t[name]}</ToggleGroupItem>)}
      </ToggleGroup>

      {part === "weather" && (forecast
        ? <Weather forecast={forecast} highest={summary.highest} reasons={conditions!.reasons} day={day} onDay={setDay} />
        : forecast === null ? <p>{t.weatherFailed}</p> : <><Waiting /><Waiting /></>)}
      {part === "difficulty" && (rough ? <WaitingRatings /> : <>
        <Card
          title={t.grade}
          aside={<Rating>{t.grades[grade.level]}<Level scale="T" level={grade.level} atLeast={grade.estimated > 0} /></Rating>}
        >
          <p>
            {grade.length > summary.distance * 0.99 ? t.gradeAll(gradeName) : (
              <>{t.gradeReason(gradeName, format.length(grade.length), at(grade.longest))} {passageButton(grade.longest)}</>
            )}
          </p>
          {grade.doubtful > 0 && <p>{t.doubtful(format.length(grade.doubtful))}</p>}
          {summary.equipped > 0 && <p>{t.equipped(format.length(summary.equipped))}</p>}
          <Notes>{[grade.estimated >= 0.005 && t.estimated(format.percent(grade.estimated))]}</Notes>
        </Card>

        <Card
          title={t.exposure}
          aside={<Rating>{exposure.level === null ? t.unknown : t.exposures[exposure.level]}<Level scale="E" level={exposure.level} atLeast={exposure.atLeast} /></Rating>}
        >
          {exposure.level === null && <p>{t.exposureUnknown}</p>}
          {exposure.level === 0 && <p>{t.exposureNone}</p>}
          {!!exposure.level && (
            <p>
              {t.exposureReason(format.length(exposure.length), format.length(exposure.longest!.length), at(exposure.longest!))}
              {" "}{exposure.side && t.sides[exposure.side]} {passageButton(exposure.longest!)}
            </p>
          )}
          {exposure.level !== null && exposure.unknown > 0 && <p>{t.exposurePartly(format.length(exposure.unknown))}</p>}
          {exposure.level !== null && exposure.atLeast && <p>{t.exposureAtLeast}</p>}
          <Notes>{[
            exposure.mapped !== null && exposure.level !== exposure.mapped && t.exposureRange(`E${exposure.mapped}`),
            exposure.level !== null && !exposure.atLeast && t.reliefPrecision,
          ]}</Notes>
        </Card>

        <Card title={t.orientation} aside={<Rating>{summary.visibility ? t.visibilities[summary.visibility] : t.unknown}</Rating>}>
          {summary.visibility === null && <p>{t.visibilityUnknown}</p>}
          {summary.visibility !== null && summary.visibilityUnknown > 0 && <p>{t.visibilityPartly(format.length(summary.visibilityUnknown))}</p>}
        </Card>
      </>)}

      <p className="text-xs text-muted-foreground">{t.safety}</p>
    </>
  );
}
