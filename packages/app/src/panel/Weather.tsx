import type { Track } from "@rando/engine";
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, type LucideIcon, Snowflake, Sun, Thermometer, ThermometerSnowflake, Wind,
} from "lucide-react";
import { Fragment, useState } from "react";
import type { Hourly } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";
import { cloudAt, daysOf, daytime, type Hazard, hourOf, type judge, type Sky, skyOf, valuesOf } from "./conditions.ts";

interface Props {
  /** Forecast at the start, then at the highest point. */
  forecast: Hourly[];
  track: Track;
  highest: number;
  conditions: ReturnType<typeof judge>;
  day: number;
  onDay: (day: number) => void;
}

const SKY_ICONS: Record<Sky, LucideIcon> = { clear: Sun, partly: CloudSun, overcast: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };
const HAZARD_ICONS: Record<Hazard, LucideIcon> = { storm: CloudLightning, snow: Snowflake, gusts: Wind, frost: ThermometerSnowflake, cloud: CloudFog };

/** Services that gather the official warnings and the avalanche bulletins of the countries of Europe. */
const OFFICIAL = { Meteoalarm: "https://meteoalarm.org", "avalanches.org": "https://www.avalanches.org" };

function SkyIcon({ code, className }: { code: number | null | undefined; className: string }) {
  const { t } = useI18n();
  if (code === null || code === undefined) return <span className={className}>?</span>;
  const Icon = SKY_ICONS[skyOf(code)];
  return <Icon role="img" aria-label={t.skies[skyOf(code)]} className={className}><title>{t.skies[skyOf(code)]}</title></Icon>;
}

/** The week at a glance, what to expect on the chosen day, then its hours. All of it fits in the panel. */
export function Weather({ forecast, track, highest, conditions, day, onDay }: Props) {
  const { t, format } = useI18n();
  const [place, setPlace] = useState(1);
  const hourly = forecast[place];
  const places = [[t.weatherStart, track.points[0][2]], [t.weatherTop, highest]] as const;
  const hours = daytime(hourly, day).filter((i) => hourOf(hourly.time[i]) % 2 === 0);
  const rows = [
    [Thermometer, t.temperature, "temperature_2m", 0],
    [Droplets, t.rain, "precipitation", 1],
    [Wind, t.gusts, "wind_gusts_10m", 0],
    [Cloud, t.cloudAround, cloudAt(places[place][1]), 0],
  ] as const;

  return (
    <section className="grid gap-3 border-t pt-4">
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-2 text-base font-semibold">{t.weather}<span className="text-sm">{t.verdicts[conditions.verdict]}</span></h3>
      <ToggleGroup type="single" className="w-full" aria-label={t.day} value={String(day)} onValueChange={(value) => value && onDay(+value)}>
        {daysOf(hourly).map((date, i) => {
          const temperatures = valuesOf(hourly, i, "temperature_2m");
          return (
            <ToggleGroupItem key={date} value={String(i)} className="h-auto flex-1 flex-col gap-1 rounded-md! px-0 py-2 text-xs tabular-nums">
              <span className="whitespace-nowrap">{format.day(date)}</span>
              <SkyIcon className="size-5" code={Math.max(...valuesOf(hourly, i, "weather_code"))} />
              {temperatures.length > 0 && <span>{format.number(Math.max(...temperatures))}°<span className="block font-normal text-muted-foreground">{format.number(Math.min(...temperatures))}°</span></span>}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      {conditions.reasons.length > 0 && (
        <ul className="grid gap-1">
          {conditions.reasons.map(([hazard, reason]) => {
            const Icon = HAZARD_ICONS[hazard];
            return <li key={reason} className="flex gap-2"><Icon className="mt-0.75 size-4 shrink-0" aria-hidden />{reason}</li>;
          })}
        </ul>
      )}
      <ToggleGroup type="single" variant="outline" className="w-full" aria-label={t.altitude} value={String(place)} onValueChange={(value) => value && setPlace(+value)}>
        {places.map(([name, altitude], i) => (
          <ToggleGroupItem key={name} value={String(i)} className="h-auto flex-1 flex-wrap gap-x-1.5 gap-y-0 py-1.5">{name}<span className="font-normal text-muted-foreground tabular-nums">{format.metres(altitude)}</span></ToggleGroupItem>
        ))}
      </ToggleGroup>
      <table className="w-full table-fixed text-center text-xs tabular-nums">
        <thead>
          <tr>{hours.map((i) => <th key={i} scope="col" className="pb-1 font-normal text-muted-foreground">{hourOf(hourly.time[i])} h</th>)}</tr>
          <tr>{hours.map((i) => <td key={i}><SkyIcon className="mx-auto size-5" code={hourly.weather_code[i]} /></td>)}</tr>
        </thead>
        {rows.map(([Icon, label, key, digits]) => (
          <tbody key={key}>
            <tr><th scope="rowgroup" colSpan={hours.length} className="pt-3 pb-0.5 text-left font-normal text-muted-foreground"><span className="flex items-center gap-1.5"><Icon className="size-3.5" aria-hidden />{label}</span></th></tr>
            <tr>{hours.map((i) => <td key={i} className={hourly[key][i] ? "font-semibold" : "text-muted-foreground"}>{hourly[key][i] === null ? "?" : format.number(hourly[key][i]!, digits)}</td>)}</tr>
          </tbody>
        ))}
      </table>
      <p className="text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4">
        {t.computed} {t.official}
        {Object.entries(OFFICIAL).map(([name, address]) => <Fragment key={name}> <a href={address} target="_blank" rel="noreferrer">{name}</a></Fragment>)}
      </p>
    </section>
  );
}
