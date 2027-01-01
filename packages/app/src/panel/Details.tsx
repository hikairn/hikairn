import {
  boundsOf,
  distancesOf,
  FINE,
  type Limits as Needs,
  type Passage,
  pixelMeters,
  summarize,
  type Track,
} from "@hikairn/engine";
import { Ban, CircleCheck, CircleHelp, CloudSun, Navigation, TriangleAlert } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { onPhone } from "../data/phone.ts";
import { loadForecast } from "../data/weather.ts";
import { datesOf, judgeDay } from "./conditions.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { isOver, limitsOf } from "../limits.ts";
import { useParts, useStore } from "../store.ts";
import { useAnswer } from "../useAnswer.ts";
import { Button } from "../ui/button.tsx";
import { Chevron } from "../ui/chevron.tsx";
import { Choice } from "../ui/choice.tsx";
import { Skeleton } from "../ui/skeleton.tsx";
import { Answer } from "./Answer.tsx";
import { Card } from "./Card.tsx";
import { AllFigures, useHours } from "./Figures.tsx";
import { Notes } from "../ui/notes.tsx";
import { Limits } from "./Limits.tsx";
import { ProfileCard } from "./ProfileCard.tsx";
import { Weather } from "./Weather.tsx";

/**
 * Part of the way from which a grade is that of all of it, then the least that is worth telling as
 * a guess.
 */
const [ALL, TOLD] = [0.99, 0.005];

/** What a kind of difficulty comes to, beside its title. */
const Rating = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-2 font-medium">{children}</span>
);

/** What stands in for a block until it is known. */
export const Waiting = ({ title }: { title?: string }) => (
  <Card title={title}>
    <Skeleton className="h-4" />
    <Skeleton className="h-4 w-2/3" />
  </Card>
);
export const WaitingAnswer = () => (
  <div className="grid gap-3">
    <Skeleton className="h-5" />
    <Skeleton className="h-5 w-3/4" />
  </div>
);
export function WaitingRatings() {
  const { t } = useI18n();
  return (
    <>
      <Waiting title={t.grade} />
      <Waiting title={t.exposure} />
      <Waiting title={t.orientation} />
    </>
  );
}

/** Answers whether a hike suits the user, then explains each rating. */
export function Details({
  name,
  track,
  rough,
  needs,
}: {
  name: string;
  track: Track;
  rough: boolean;
  needs?: Needs;
}) {
  const { t, format } = useI18n();
  const { range, outing } = useParts("range", "outing");
  const limits = limitsOf(range);
  const summary = useMemo(() => summarize(track), [track]);
  const hours = useHours()(summary);
  const distances = useMemo(() => distancesOf(track), [track]);
  const forecast = useAnswer(
    !rough &&
      (() =>
        loadForecast(
          track.points.reduce((highest, point) => (point[2] > highest[2] ? point : highest)),
        )),
    [track, rough],
  );
  const [day, setDay] = useState(0);
  const [isLimiting, setLimiting] = useState(false);
  const [part, setPart] = useState<"difficulty" | "weather">("difficulty");

  const { grade, exposure } = summary;
  const at = ({ from }: Passage) => format.mark(distances[from]);
  const showPassage = ({ from, to }: Passage) =>
    useStore.setState({
      focus: { bounds: boundsOf(track.points.slice(from, to + 1)) },
      cursor: from,
    });
  const passageButton = (passage: Passage) => (
    <Button variant="link" className="min-h-0 p-0" onClick={() => showPassage(passage)}>
      {t.showOnMap}
    </Button>
  );
  const gradeName = `T${grade.level}`;
  const conditions = forecast && judgeDay(forecast, day, summary.highest, t, format);

  const conditionsAnswer = forecast
    ? t.verdictOn(format.day(datesOf(forecast)[day]), t.verdicts[conditions!.verdict])
    : forecast === null && t.weatherFailed;

  const excess = [
    (grade.level ?? 0) > limits.grade && t.tooHard(gradeName, `T${limits.grade}`),
    (exposure.level ?? 0) > limits.exposure &&
      t.tooExposed(`E${exposure.level}`, `E${limits.exposure}`),
    isOver(summary.distance, "distance", range) &&
      t.tooFar(format.length(summary.distance), format.length(range.distance[1])),
    isOver(hours, "duration", range) &&
      t.tooLong(format.hours(hours), format.hours(range.duration[1])),
  ].filter((reason) => reason !== false);
  const uncertain = grade.unknown > 0 || exposure.unknown > 0 || exposure.atLeast;

  return (
    <>
      {rough ? (
        <WaitingAnswer />
      ) : (
        <ul className="grid gap-3">
          <Answer icon={excess.length ? TriangleAlert : uncertain ? CircleHelp : CircleCheck}>
            <Button
              variant="link"
              className="min-h-0 gap-1 p-0 font-semibold"
              title={t.limits}
              aria-expanded={isLimiting}
              onClick={() => setLimiting(!isLimiting)}
            >
              {excess.length ? t.beyondLimits : uncertain ? t.withinKnownLimits : t.withinLimits}
              <Chevron />
            </Button>{" "}
            {excess.join(" ")}
          </Answer>
          {forecast === undefined && (
            <li>
              <Skeleton className="h-5" />
            </li>
          )}
          {conditionsAnswer && (
            <Answer icon={CloudSun}>
              {conditions?.verdict === "against" ? (
                <strong>{conditionsAnswer}</strong>
              ) : (
                conditionsAnswer
              )}
            </Answer>
          )}
          {needs && <Answer icon={Ban}>{t.blocked(`T${needs.grade}, E${needs.exposure}`)}</Answer>}
        </ul>
      )}
      {isLimiting && (
        <Card>
          <Limits />
        </Card>
      )}
      {onPhone && !outing && !rough && (
        <Button onClick={() => useStore.setState({ ready: { route: { name, track } } })}>
          <Navigation />
          {t.follow}
        </Button>
      )}
      <Card>
        <AllFigures summary={summary} />
      </Card>
      <ProfileCard key={name} track={track} />
      <Choice
        label={t.details}
        value={part}
        onChange={setPart}
        options={[
          ["difficulty", t.difficulty],
          ["weather", t.weather],
        ]}
      />

      {part === "weather" &&
        (forecast ? (
          <Weather
            forecast={forecast}
            highest={summary.highest}
            reasons={conditions!.reasons}
            day={day}
            onDay={setDay}
          />
        ) : forecast === null ? (
          <p>{t.weatherFailed}</p>
        ) : (
          <>
            <Waiting />
            <Waiting />
          </>
        ))}
      {part === "difficulty" &&
        (rough ? (
          <WaitingRatings />
        ) : (
          <>
            <Card
              title={t.grade}
              aside={
                <Rating>
                  {grade.level === null ? t.unknown : t.grades[grade.level]}
                  <Level scale="T" level={grade.level} atLeast={grade.unknown > 0} />
                </Rating>
              }
            >
              {grade.level !== null && (
                <p>
                  {grade.length > summary.distance * ALL ? (
                    t.gradeAll(gradeName)
                  ) : (
                    <>
                      {t.gradeReason(gradeName, format.length(grade.length), at(grade.longest))}{" "}
                      {passageButton(grade.longest)}
                    </>
                  )}
                </p>
              )}
              {summary.equipped > 0 && <p>{t.equipped(format.length(summary.equipped))}</p>}
              <Notes>{[grade.unknown >= TOLD && t.ungraded(format.percent(grade.unknown))]}</Notes>
            </Card>

            <Card
              title={t.exposure}
              aside={
                <Rating>
                  {exposure.level === null ? t.unknown : t.exposures[exposure.level]}
                  <Level scale="E" level={exposure.level} atLeast={exposure.atLeast} />
                </Rating>
              }
            >
              {exposure.level === null && <p>{t.exposureUnknown}</p>}
              {exposure.level === 0 && <p>{t.exposureNone}</p>}
              {!!exposure.level && (
                <p>
                  {t.exposureReason(
                    format.length(exposure.length),
                    format.length(exposure.longest!.length),
                    at(exposure.longest!),
                  )}{" "}
                  {exposure.side && t.sides[exposure.side]} {passageButton(exposure.longest!)}
                </p>
              )}
              {exposure.level !== null && exposure.unknown > 0 && (
                <p>{t.exposurePartly(format.length(exposure.unknown))}</p>
              )}
              {exposure.level !== null && exposure.atLeast && <p>{t.exposureAtLeast}</p>}
              <Notes>
                {[
                  exposure.mapped !== null &&
                    exposure.level !== exposure.mapped &&
                    t.exposureRange(`E${exposure.mapped}`),
                  exposure.level !== null &&
                    !exposure.atLeast &&
                    t.reliefPrecision(format.height(pixelMeters(track.points[0][1], FINE))),
                ]}
              </Notes>
            </Card>

            <Card
              title={t.orientation}
              aside={
                <Rating>
                  {summary.visibility ? t.visibilities[summary.visibility] : t.unknown}
                </Rating>
              }
            >
              {summary.visibility === null && <p>{t.visibilityUnknown}</p>}
              {summary.visibility !== null && summary.visibilityUnknown > 0 && (
                <p>{t.visibilityPartly(format.length(summary.visibilityUnknown))}</p>
              )}
            </Card>
          </>
        ))}

      <p className="caption">{t.safety}</p>
    </>
  );
}
