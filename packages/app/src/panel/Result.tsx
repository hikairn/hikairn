import { boundsOf, distancesOf, type Passage, summarise, toGpx } from "@rando/engine";
import { Download, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type Hourly, loadForecast } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { Level } from "../Level.tsx";
import { limitsOf, type Selection, useParts, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { daysOf, judge } from "./conditions.ts";
import { Profile } from "./Profile.tsx";
import { Weather } from "./Weather.tsx";

function Axis({ name, value, children }: { name: string; value: ReactNode; children?: ReactNode }) {
  return (
    <section className="grid gap-1 border-t py-4">
      <h3 className="text-xs text-muted-foreground">{name}</h3>
      <p className="flex items-center gap-2 text-base font-semibold">{value}</p>
      {children}
    </section>
  );
}

function download(name: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/gpx+xml" }));
  link.download = `${name}.gpx`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Answers whether a hike suits the user, then explains each rating. */
export function Result({ name, track, needs }: Selection) {
  const { t, format } = useI18n();
  const limits = limitsOf(useParts("range").range);
  const title = name ?? t.route;
  const summary = useMemo(() => summarise(track), [track]);
  const distances = useMemo(() => distancesOf(track), [track]);
  const [forecast, setForecast] = useState<Hourly[] | "failed" | null>(null);
  const [day, setDay] = useState(0);

  useEffect(() => {
    let current = true;
    setForecast(null);
    const top = track.points.reduce((highest, point) => (point[2] > highest[2] ? point : highest));
    loadForecast([track.points[0], top])
      .then((loaded) => { if (current) setForecast(loaded); }, () => { if (current) setForecast("failed"); });
    return () => { current = false; };
  }, [track]);

  const { grade, exposure } = summary;
  const at = ({ from }: Passage) => format.kilometre(distances[from]);
  const showPassage = ({ from, to }: Passage) => useStore.setState({ focus: boundsOf(track.points.slice(from, to + 1)), cursor: from });
  const passageButton = (passage: Passage) =>
    <Button variant="link" className="h-auto p-0" onClick={() => showPassage(passage)}>{t.showPassage}</Button>;
  const gradeName = `T${grade.level}`;
  const conditions = Array.isArray(forecast) ? judge(forecast[1], day, summary.highest, t, format) : null;

  const conditionsAnswer = Array.isArray(forecast)
    ? t.verdictOn(format.day(daysOf(forecast[1])[day]), t.verdicts[conditions!.verdict])
    : forecast && t.weatherFailed;

  const excess = [
    grade.level > limits.grade && t.tooHard(gradeName, `T${limits.grade}`),
    (exposure.level ?? 0) > limits.exposure && t.tooExposed(`E${exposure.level}`, `E${limits.exposure}`),
  ].filter((reason) => reason !== false);
  const uncertain = grade.estimated > 0 || exposure.unknown > 0 || exposure.atLeast;
  const facts = [
    [t.hours, format.hours(summary.hours)],
    [t.distance, format.length(summary.distance)],
    [t.climb, format.metres(summary.ascent)],
    [t.descent, format.metres(summary.descent)],
  ];

  return (
    <div className="grid gap-4 p-4">
      <div className="grid gap-2">
        <div className="flex items-start gap-1">
          <h2 className="mr-auto pt-1 text-xl font-semibold text-balance wrap-anywhere">{title}</h2>
          <Button variant="ghost" size="icon" aria-label={t.exportGpx} title={t.exportGpx} onClick={() => download(title, toGpx(title, track.points))}><Download /></Button>
          <Button variant="ghost" size="icon" aria-label={t.close} title={t.close} onClick={useStore.getState().close}><X /></Button>
        </div>
        <p><strong>{excess.length ? t.beyondLimits : uncertain ? t.withinKnownLimits : t.withinLimits}</strong> {excess.join(" ")}</p>
        {conditionsAnswer && <p>{conditions?.verdict === "against" ? <strong>{conditionsAnswer}</strong> : conditionsAnswer}</p>}
        {needs && <p>{t.blocked(`T${needs.grade}, E${needs.exposure}`)}</p>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {facts.map(([label, value]) => (
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-base font-semibold tabular-nums">{value}</dd></div>
        ))}
      </dl>
      <Profile track={track} />

      <div>
        <Axis
          name={t.grade}
          value={<><Level scale="T" level={grade.level} prefix={grade.estimated ? "≥ " : ""} /> {t.grades[grade.level]}</>}
        >
          <p>
            {grade.length > summary.distance * 0.99 ? t.gradeAll(gradeName) : (
              <>{t.gradeReason(gradeName, format.length(grade.length), at(grade.longest))} {passageButton(grade.longest)}</>
            )}
          </p>
          {grade.estimated >= 0.005 && <p>{t.estimated(format.percent(grade.estimated))}</p>}
          {grade.doubtful > 0 && <p>{t.doubtful(format.length(grade.doubtful))}</p>}
          {summary.equipped > 0 && <p>{t.equipped(format.length(summary.equipped))}</p>}
        </Axis>

        <Axis
          name={t.exposure}
          value={<><Level scale="E" level={exposure.level} prefix={exposure.level !== null && exposure.atLeast ? "≥ " : ""} /> {exposure.level === null ? t.unknown : t.exposures[exposure.level]}</>}
        >
          {exposure.level === null && <p>{t.exposureUnknown}</p>}
          {exposure.level === 0 && <p>{t.exposureNone}</p>}
          {!!exposure.level && (
            <p>
              {t.exposureReason(format.length(exposure.lengths[exposure.level]), format.length(exposure.longest!.length), at(exposure.longest!))}
              {" "}{exposure.side && t.sides[exposure.side]} {passageButton(exposure.longest!)}
            </p>
          )}
          {exposure.mapped !== null && exposure.level !== exposure.mapped && <p>{t.exposureRange(`E${exposure.mapped}`)}</p>}
          {exposure.level !== null && exposure.unknown > 0 && <p>{t.exposurePartly(format.length(exposure.unknown))}</p>}
          {exposure.level !== null && exposure.atLeast && <p>{t.exposureAtLeast}</p>}
          {exposure.level !== null && !exposure.atLeast && <p className="text-xs text-muted-foreground">{t.reliefPrecision}</p>}
        </Axis>

        <Axis name={t.orientation} value={summary.visibility ? t.visibilities[summary.visibility] : t.unknown}>
          {summary.visibility === null && <p>{t.visibilityUnknown}</p>}
          {summary.visibility !== null && summary.visibilityUnknown > 0 && <p>{t.visibilityPartly(format.length(summary.visibilityUnknown))}</p>}
        </Axis>

        <Axis name={t.conditions} value={conditions ? t.verdicts[conditions.verdict] : forecast ? t.verdicts.unknown : t.weatherLoading}>
          {forecast === "failed" && <p>{t.weatherFailed}</p>}
          {conditions?.reasons.map((reason) => <p key={reason}>{reason}</p>)}
        </Axis>
      </div>

      {Array.isArray(forecast) && <Weather forecast={forecast} track={track} highest={summary.highest} day={day} onDay={setDay} />}
      <p className="text-xs text-muted-foreground">{t.safety}</p>
    </div>
  );
}
