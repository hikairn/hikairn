import { boundsOf, distancesOf, isSame, READ_EVERY, type Limits, type Passage, summarize, toGpx, type Track } from "@hikairn/engine";
import { ArrowLeftRight, Ban, CircleCheck, CircleHelp, CloudSun, Download, Navigation, Repeat, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { onPhone } from "../data/phone.ts";
import { download } from "../data/files.ts";
import { loadForecast } from "../data/weather.ts";
import { datesOf, judge } from "../conditions.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { isOver, limitsOf } from "../limits.ts";
import { type Selection, useParts, useStore } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { useRecord } from "../useOuting.ts";
import { Button, IconButton } from "../ui/button.tsx";
import { Choice } from "../ui/choice.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Answer } from "./Answer.tsx";
import { Card } from "./Card.tsx";
import { AllFigures, useHours } from "./Figures.tsx";
import { HeartButton } from "./HeartButton.tsx";
import { Notes } from "../ui/notes.tsx";
import { Profile } from "./Profile.tsx";
import { Weather } from "./Weather.tsx";

/** Part of the way from which a grade is that of all of it, then the least that is worth telling as a guess. */
const [ALL, TOLD] = [0.99, 0.005];

/** What a kind of difficulty comes to, beside its title. */
const Rating = ({ children }: { children: ReactNode }) => <span className="flex items-center gap-2 font-medium">{children}</span>;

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
    <div className="grid gap-4 p-edge max-md:pt-2">
      <div data-head className="-mt-1.5 -mr-2 -mb-2 flex items-start gap-1 pb-2">
        <h2 className="mr-auto min-w-0 flex-1 pt-1.5 text-xl font-semibold text-balance wrap-anywhere">
          {saved ? (
            <textarea
              key={saved} rows={1}
              className="-ml-1 block w-full resize-none rounded-sm px-1 outline-none field-sizing-content hover:bg-muted focus:bg-muted" aria-label={t.name} title={t.name} defaultValue={title}
              onBlur={({ target }) => rename(target.value.trim())}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                event.currentTarget.blur();
              }}
            />
          ) : title}
        </h2>
        <HeartButton liked={!!saved} disabled={!ready} onClick={() => toggleSaved(title)} />
        <IconButton label={t.exportGpx} disabled={!ready} onClick={() => download(title, "gpx", toGpx(title, track!.points))}><Download /></IconButton>
        <IconButton label={t.close} onClick={useStore.getState().close}><X /></IconButton>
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
  const open = stops.length > 1 && !isSame(stops[0], stops.at(-1)!);
  const summary = useMemo(() => summarize(track), [track]);
  const hours = useHours()(summary);
  const distances = useMemo(() => distancesOf(track), [track]);
  const forecast = useAnswer(!rough && (() => loadForecast(track.points.reduce((highest, point) => (point[2] > highest[2] ? point : highest)))), [track, rough]);
  const [day, setDay] = useState(0);
  const [part, setPart] = useState<"difficulty" | "weather">("difficulty");

  const { grade, exposure } = summary;
  const at = ({ from }: Passage) => format.mark(distances[from]);
  const showPassage = ({ from, to }: Passage) => useStore.setState({ focus: { bounds: boundsOf(track.points.slice(from, to + 1)) }, cursor: from });
  const passageButton = (passage: Passage) =>
    <Button variant="link" className="min-h-0 p-0" onClick={() => showPassage(passage)}>{t.showPassage}</Button>;
  const gradeName = `T${grade.level}`;
  const conditions = forecast && judge(forecast, day, summary.highest, t, format);

  const conditionsAnswer = forecast
    ? t.verdictOn(format.day(datesOf(forecast)[day]), t.verdicts[conditions!.verdict])
    : forecast === null && t.weatherFailed;

  const excess = [
    grade.level > limits.grade && t.tooHard(gradeName, `T${limits.grade}`),
    (exposure.level ?? 0) > limits.exposure && t.tooExposed(`E${exposure.level}`, `E${limits.exposure}`),
    isOver(summary.distance, "distance", range) && t.tooFar(format.length(summary.distance), format.length(range.distance[1])),
    isOver(hours, "duration", range) && t.tooLong(format.hours(hours), format.hours(range.duration[1])),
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
      <Card><AllFigures summary={summary} /></Card>
      <Card title={t.profile}><Profile track={track} /></Card>
      <Choice label={t.details} value={part} onChange={setPart} options={[["difficulty", t.difficulty], ["weather", t.weather]]} />

      {part === "weather" && (forecast
        ? <Weather forecast={forecast} highest={summary.highest} reasons={conditions!.reasons} day={day} onDay={setDay} />
        : forecast === null ? <p>{t.weatherFailed}</p> : <><Waiting /><Waiting /></>)}
      {part === "difficulty" && (rough ? <WaitingRatings /> : <>
        <Card
          title={t.grade}
          aside={<Rating>{t.grades[grade.level]}<Level scale="T" level={grade.level} atLeast={grade.estimated > 0} /></Rating>}
        >
          <p>
            {grade.length > summary.distance * ALL ? t.gradeAll(gradeName) : (
              <>{t.gradeReason(gradeName, format.length(grade.length), at(grade.longest))} {passageButton(grade.longest)}</>
            )}
          </p>
          {grade.doubtful > 0 && <p>{t.doubtful(format.length(grade.doubtful))}</p>}
          {summary.equipped > 0 && <p>{t.equipped(format.length(summary.equipped))}</p>}
          <Notes>{[grade.estimated >= TOLD && t.estimated(format.percent(grade.estimated))]}</Notes>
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
            exposure.level !== null && !exposure.atLeast && t.reliefPrecision(format.height(READ_EVERY)),
          ]}</Notes>
        </Card>

        <Card title={t.orientation} aside={<Rating>{summary.visibility ? t.visibilities[summary.visibility] : t.unknown}</Rating>}>
          {summary.visibility === null && <p>{t.visibilityUnknown}</p>}
          {summary.visibility !== null && summary.visibilityUnknown > 0 && <p>{t.visibilityPartly(format.length(summary.visibilityUnknown))}</p>}
        </Card>
      </>)}

      <p className="caption">{t.safety}</p>
    </>
  );
}
