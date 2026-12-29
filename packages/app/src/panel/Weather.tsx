import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, type LucideIcon, Snowflake, Sun, Thermometer, ThermometerSnowflake, Wind,
} from "lucide-react";
import { Fragment } from "react";
import type { Hourly } from "../data/weather.ts";
import { useI18n } from "../i18n.ts";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group.tsx";
import { cloudAt, daysOf, daytime, type Hazard, hourOf, type judge, type Sky, skyOf, valuesOf } from "./conditions.ts";
import { Answer } from "./Answer.tsx";
import { Card } from "./Card.tsx";
import { Notes } from "./Notes.tsx";

interface Props {
  /** Forecast at the highest point, then its altitude. */
  forecast: Hourly;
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

/** The week at a glance, then the chosen day at the highest point: what to expect, and its hours. */
export function Weather({ forecast, highest, reasons, day, onDay }: Props) {
  const { t, format } = useI18n();
  const hours = daytime(forecast, day).filter((i) => hourOf(forecast.time[i]) % 2 === 0);
  const columns = [
    [Thermometer, t.temperature, "°C", forecast.temperature_2m, 0],
    [Droplets, t.rain, "mm", forecast.precipitation, 1],
    [Wind, t.gusts, "km/h", forecast.wind_gusts_10m, 0],
    [Cloud, t.cloudAround, "%", forecast[cloudAt(highest)], 0],
  ] as const;

  return (
    <>
      <Card>
        <ToggleGroup type="single" className="-mx-2 grid w-auto grid-cols-7 gap-0.5" aria-label={t.day} value={String(day)} onValueChange={(value) => value && onDay(+value)}>
          {daysOf(forecast).map((date, i) => {
            const temperatures = valuesOf(forecast, i, "temperature_2m");
            return (
              <ToggleGroupItem key={date} value={String(i)} aria-label={format.day(date)} className="h-auto flex-col gap-0 rounded-md! px-0 py-2.5 tabular-nums">
                <span className="text-xs font-normal first-letter:uppercase">{format.weekday(date)}</span>
                <SkyIcon className="my-2.5 size-5! text-foreground" code={Math.max(...valuesOf(forecast, i, "weather_code"))} />
                {temperatures.length > 0 && (
                  <>
                    <span className="font-semibold text-foreground">{format.number(Math.max(...temperatures))}°</span>
                    <span className="text-xs font-normal">{format.number(Math.min(...temperatures))}°</span>
                  </>
                )}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </Card>

      <Card
        title={<span className="inline-block first-letter:uppercase">{format.day(daysOf(forecast)[day])}</span>}
        aside={<span className="text-xs text-muted-foreground">{t.weatherTop}, {format.metres(highest)}</span>}
      >
        {reasons.length > 0 && (
          <ul className="grid gap-3">
            {reasons.map(([hazard, reason]) => <Answer key={reason} icon={HAZARD_ICONS[hazard]}>{reason}</Answer>)}
          </ul>
        )}
        <table className="mt-1 w-full table-fixed text-right tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <td className="w-11" /><td className="w-9" />
              {columns.map(([Icon, label, unit]) => (
                <th key={label} scope="col" title={label} aria-label={label} className="pb-3 font-normal"><Icon className="mb-1 ml-auto size-4" aria-hidden />{unit}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hours.map((i) => (
              <tr key={i} className="border-t">
                <th scope="row" className="py-2.5 text-left text-xs font-normal whitespace-nowrap text-muted-foreground">{hourOf(forecast.time[i])} h</th>
                <td><SkyIcon className="ml-auto size-5" code={forecast.weather_code[i]} /></td>
                {columns.map(([, label, , values, digits]) => (
                  <td key={label} className={values[i] ? "font-medium" : "text-muted-foreground"}>{values[i] === null ? "?" : format.number(values[i], digits)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-2">
        <p className="text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4">
          {t.official}
          {Object.entries(OFFICIAL).map(([name, address]) => <Fragment key={name}> <a href={address} target="_blank" rel="noreferrer">{name}</a></Fragment>)}
        </p>
        <Notes>{[t.computed]}</Notes>
      </div>
    </>
  );
}
