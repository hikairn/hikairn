import type { Track } from "@hikairn/engine";
import { cn } from "cn";
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, type LucideIcon, Snowflake, Sun, Thermometer, ThermometerSnowflake, Wind,
} from "lucide-react";
import { Fragment } from "react";
import type { Hourly } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";
import { cloudAt, daysOf, daytime, type Hazard, hourOf, type judge, type Sky, skyOf, valuesOf } from "./conditions.ts";

interface Props {
  /** Forecast at the start, then at the highest point. */
  forecast: Hourly[];
  track: Track;
  highest: number;
  reasons: ReturnType<typeof judge>["reasons"];
  day: number;
  onDay: (day: number) => void;
}

const SKY_ICONS: Record<Sky, LucideIcon> = { clear: Sun, partly: CloudSun, overcast: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };
const HAZARD_ICONS: Record<Hazard, LucideIcon> = { storm: CloudLightning, snow: Snowflake, gusts: Wind, frost: ThermometerSnowflake, cloud: CloudFog };

/** Services that gather the official warnings and the avalanche bulletins of the countries of Europe. */
const OFFICIAL = { Meteoalarm: "https://meteoalarm.org", "avalanches.org": "https://www.avalanches.org" };

function SkyIcon({ code, className }: { code: number | null | undefined; className: string }) {
  const { t } = useI18n();
  if (!Number.isFinite(code)) return <span className={className}>?</span>;
  const sky = skyOf(code!);
  const Icon = SKY_ICONS[sky];
  return <Icon role="img" aria-label={t.skies[sky]} className={className}><title>{t.skies[sky]}</title></Icon>;
}

/** The week at a glance, what to expect on the chosen day, then its hours. */
export function Weather({ forecast: [start, top], track, highest, reasons, day, onDay }: Props) {
  const { t, format } = useI18n();
  const hours = daytime(top, day).filter((i) => hourOf(top.time[i]) % 2 === 0);
  const temperature = (place: string, altitude: number, { temperature_2m }: Hourly) => [Thermometer, t.temperature, temperature_2m, 0, `${place} ${format.metres(altitude)}`] as const;
  const rows = [
    ...(track.points[0][2] < highest ? [temperature(t.weatherStart, track.points[0][2], start)] : []),
    temperature(t.weatherTop, highest, top),
    [Droplets, t.rain, top.precipitation, 1],
    [Wind, t.gusts, top.wind_gusts_10m, 0],
    [Cloud, t.cloudAround, top[cloudAt(highest)], 0],
  ] as const;

  return (
    <section className="grid gap-3">
      <ToggleGroup type="single" small orientation="vertical" className="-mx-3 w-auto flex-col" aria-label={t.day} value={String(day)} onValueChange={(value) => value && onDay(+value)}>
        {daysOf(top).map((date, i) => {
          const temperatures = valuesOf(top, i, "temperature_2m");
          const code = Math.max(...valuesOf(top, i, "weather_code"));
          return (
            <ToggleGroupItem key={date} value={String(i)} className="justify-start gap-3 rounded-md! tabular-nums">
              <span className="w-28 text-left first-letter:uppercase">{format.day(date)}</span>
              <SkyIcon className="size-5" code={code} />
              <span className="grow truncate text-left font-normal">{code >= 0 && t.skies[skyOf(code)]}</span>
              {temperatures.length > 0 && [Math.min, Math.max].map((pick, i) => <span key={i} className={cn("w-9 text-right", !i && "font-normal")}>{format.number(pick(...temperatures))}°</span>)}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      {reasons.length > 0 && (
        <ul className="grid gap-1">
          {reasons.map(([hazard, reason]) => {
            const Icon = HAZARD_ICONS[hazard];
            return <li key={reason} className="flex gap-2"><Icon className="mt-0.75 size-4 shrink-0" aria-hidden />{reason}</li>;
          })}
        </ul>
      )}
      <table className="w-full table-fixed text-center text-xs tabular-nums">
        <thead>
          <tr>{hours.map((i) => <th key={i} scope="col" className="pb-1 font-normal text-muted-foreground">{hourOf(top.time[i])} h</th>)}</tr>
          <tr>{hours.map((i) => <td key={i}><SkyIcon className="mx-auto size-5" code={top.weather_code[i]} /></td>)}</tr>
        </thead>
        {rows.map(([Icon, label, values, digits, place = ""]) => (
          <tbody key={label + place}>
            <tr><th scope="rowgroup" colSpan={hours.length} className="pt-2 font-normal text-muted-foreground"><span className="flex items-center gap-1.5"><Icon className="size-3.5" aria-hidden />{label}<span className="ml-auto">{place}</span></span></th></tr>
            <tr>{hours.map((i) => <td key={i} className={values[i] ? "font-semibold" : "text-muted-foreground"}>{values[i] === null ? "?" : format.number(values[i], digits)}</td>)}</tr>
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
