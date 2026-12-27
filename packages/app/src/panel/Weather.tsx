import type { Track } from "@rando/engine";
import { useState } from "react";
import type { Hourly } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { Picker } from "../ui/picker.tsx";
import { daysOf, daytime, hourOf } from "./conditions.ts";

interface Props {
  /** Forecast at the start, then at the highest point. */
  forecast: Hourly[];
  track: Track;
  highest: number;
  day: number;
  onDay: (day: number) => void;
}

/** Rough outline of France, where the linked official services apply. */
const inFrance = ([lon, lat]: readonly number[]) => lon > -5.2 && lon < 7.8 && lat > 42.3 && lat < 51.1;

export function Weather({ forecast, track, highest, day, onDay }: Props) {
  const { t, format } = useI18n();
  const [place, setPlace] = useState(1);
  const hourly = forecast[place];
  const hours = daytime(hourly, day).filter((i) => hourOf(hourly.time[i]) % 2 === 0);
  const rows = [
    [t.temperature, "temperature_2m", 0],
    [t.rain, "precipitation", 1],
    [t.gusts, "wind_gusts_10m", 0],
    [t.cloudLow, "cloud_cover_low", 0],
    [t.cloudMid, "cloud_cover_mid", 0],
    [t.cloudHigh, "cloud_cover_high", 0],
  ] as const;

  return (
    <section className="grid gap-3 border-t pt-4">
      <h2 className="text-base font-semibold">{t.weather}</h2>
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Picker
          label={t.day} value={String(day)} onChange={(value) => onDay(+value)}
          options={daysOf(hourly).map((date, i) => ({ value: String(i), label: format.day(date) }))}
        />
        <Picker
          label={t.altitude} className="w-full" value={String(place)} onChange={(value) => setPlace(+value)}
          options={[
            { value: "0", label: t.weatherStart(format.metres(track.points[0][2])) },
            { value: "1", label: t.weatherTop(format.metres(highest)) },
          ]}
        />
      </div>
      <div className="overflow-x-auto [scrollbar-width:thin]" tabIndex={0}>
        <table className="text-xs tabular-nums [&_td]:border-b [&_td]:p-2 [&_td]:text-right [&_th]:border-b [&_th]:p-2 [&_th]:text-right [&_th]:font-normal [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:bg-background [&_th:first-child]:pl-0 [&_th:first-child]:text-left [&_th:first-child]:whitespace-nowrap [&_thead]:text-muted-foreground">
          <thead>
            <tr><th scope="col">{t.hour}</th>{hours.map((i) => <th key={i} scope="col">{hourOf(hourly.time[i])}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(([label, key, digits]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                {hours.map((i) => <td key={i}>{hourly[key][i] === null ? "?" : format.number(hourly[key][i]!, digits)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t.computed}</p>
      {inFrance(track.points[0]) ? (
        <p className="[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4">
          {t.official}{" "}
          <a href="https://vigilance.meteofrance.fr" target="_blank" rel="noreferrer">{t.vigilance}</a>,{" "}
          <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noreferrer">{t.avalanche}</a>.
        </p>
      ) : <p>{t.officialElsewhere}</p>}
    </section>
  );
}
